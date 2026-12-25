import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-retention-secret", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const day = 86400000;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const expected = Deno.env.get("RETENTION_CRON_SECRET");
  const supplied = req.headers.get("x-retention-secret");
  if (!expected || !supplied || supplied !== expected) return reply({ error: "Unauthorized" }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !service) return reply({ error: "Worker is not configured" }, 503);

  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const now = new Date();
  const today = isoDate(now);
  let created = 0;
  const failures: string[] = [];

  async function enqueue(item: { user_id: string; notification_type: string; title: string; body: string; dedupe_key: string; action_path?: string }) {
    const { error } = await db.from("studio_notifications").upsert({
      ...item, scheduled_for: now.toISOString()
    });
    if (error && error.code !== "23505") failures.push(error.message);
    else if (!error) created++;
  }

  const { data: prefs, error: prefsError } = await db.from("studio_notification_preferences")
    .select("user_id,booking_reminders,gallery_updates,storage_renewal_reminders,occasion_reminders");
  if (prefsError) return reply({ error: "Could not load notification preferences" }, 500);
  const preferenceByUser = new Map((prefs ?? []).map(p => [p.user_id, p]));

  const { data: bookings, error: bookingError } = await db.from("bookings")
    .select("id,client_id,starts_at,status").eq("brand", "studio")
    .in("status", ["confirmed"]).gte("starts_at", now.toISOString())
    .lte("starts_at", new Date(now.getTime() + 25 * 3600000).toISOString()).limit(500);
  if (bookingError) failures.push(bookingError.message);
  for (const b of bookings ?? []) {
    if (preferenceByUser.get(b.client_id)?.booking_reminders === false) continue;
    await enqueue({ user_id: b.client_id, notification_type: "booking_reminder", title: "Your studio session is tomorrow", body: "Your confirmed Dignified Media session is coming up. Open your booking for the details.", dedupe_key: `booking:${b.id}:24h`, action_path: "/booking" });
  }

  const { data: subs, error: subError } = await db.from("storage_subscriptions")
    .select("id,user_id,ends_at,status,grace_ends_at").in("status", ["active","grace_period"]).limit(1000);
  if (subError) failures.push(subError.message);
  for (const sub of subs ?? []) {
    if (preferenceByUser.get(sub.user_id)?.storage_renewal_reminders === false) continue;
    const end = new Date(sub.ends_at);
    const daysLeft = Math.ceil((end.getTime() - now.getTime()) / day);
    if (sub.status === "active" && [7, 3, 1].includes(daysLeft)) {
      await enqueue({ user_id: sub.user_id, notification_type: "storage_renewal", title: "Your photo storage plan is nearing renewal", body: `Your storage plan ends in ${daysLeft} day(s). Renew it in the app to keep your archive available.`, dedupe_key: `storage:${sub.id}:renew:${isoDate(end)}:${daysLeft}`, action_path: "/profile" });
    }
    if (sub.status === "active" && end.getTime() <= now.getTime()) {
      const graceEnd = new Date(end.getTime() + 7 * day).toISOString();
      const { error } = await db.from("storage_subscriptions").update({ status: "grace_period", grace_ends_at: graceEnd }).eq("id", sub.id).eq("status", "active");
      if (error) failures.push(error.message);
      await enqueue({ user_id: sub.user_id, notification_type: "storage_grace", title: "Your storage plan is in its grace period", body: "Your plan has ended. Renew within the grace period to maintain uninterrupted archive access. Your stored media is not automatically deleted.", dedupe_key: `storage:${sub.id}:grace`, action_path: "/profile" });
    }
    if (sub.status === "grace_period" && sub.grace_ends_at && new Date(sub.grace_ends_at).getTime() <= now.getTime()) {
      const { error } = await db.from("storage_subscriptions").update({ status: "expired" }).eq("id", sub.id).eq("status", "grace_period");
      if (error) failures.push(error.message);
      await enqueue({ user_id: sub.user_id, notification_type: "storage_grace", title: "Your storage subscription has expired", body: "Your subscription is now expired. Contact the studio to restore a plan. Your stored media has not been deleted.", dedupe_key: `storage:${sub.id}:expired`, action_path: "/profile" });
    }
  }

  const { data: occasions, error: occasionError } = await db.from("studio_occasion_reminders")
    .select("id,user_id,title,occasion_date,repeat_annually,reminder_days_before").eq("active", true).limit(1000);
  if (occasionError) failures.push(occasionError.message);
  for (const item of occasions ?? []) {
    if (preferenceByUser.get(item.user_id)?.occasion_reminders !== true) continue;
    const source = new Date(`${item.occasion_date}T12:00:00.000Z`);
    let next = new Date(source);
    if (item.repeat_annually) {
      next.setUTCFullYear(now.getUTCFullYear());
      if (isoDate(next) < today) next.setUTCFullYear(now.getUTCFullYear() + 1);
    }
    const reminderDate = new Date(next.getTime() - Number(item.reminder_days_before) * day);
    if (isoDate(reminderDate) !== today) continue;
    await enqueue({ user_id: item.user_id, notification_type: "occasion_reminder", title: `${item.title} is coming up`, body: "A special occasion is approaching. It could be the perfect time to plan a portrait or celebration session with Dignified Media.", dedupe_key: `occasion:${item.id}:${isoDate(next)}`, action_path: "/profile" });
  }

  // Deliver due inbox items to opted-in Expo devices. Queue claiming is atomic,
  // and failed deliveries are retried by the next scheduled run (up to five attempts).
  const { data: claimed, error: claimError } = await db.rpc("claim_studio_push_notifications", { p_limit: 100 });
  if (claimError) {
    failures.push(claimError.message);
  } else if (claimed?.length) {
    const userIds = [...new Set(claimed.map((item: any) => item.user_id))];
    const [deviceResult, preferenceResult] = await Promise.all([
      db.from("studio_push_devices").select("id,user_id,expo_push_token").eq("enabled", true).in("user_id", userIds),
      db.from("studio_notification_preferences").select("user_id,push_enabled,message_updates,payment_updates,booking_reminders,gallery_updates,storage_renewal_reminders,occasion_reminders,marketing_messages,course_announcements,lesson_reminders,enrollment_progress_updates,course_completion_updates").in("user_id", userIds)
    ]);
    if (deviceResult.error) failures.push(deviceResult.error.message);
    if (preferenceResult.error) failures.push(preferenceResult.error.message);
    if (deviceResult.error || preferenceResult.error) {
      const reason = "Could not load push devices or customer preferences";
      for (const notification of claimed) {
        const { error } = await db.from("studio_notifications").update({
          push_status: "failed", push_error: reason
        }).eq("id", notification.notification_id).eq("push_status", "sending");
        if (error) failures.push(error.message);
      }
    } else {
      const preferencesByUser = new Map((preferenceResult.data ?? []).map((p: any) => [p.user_id, p]));
      const pushAllowed = (notification: any) => {
        const preference = preferencesByUser.get(notification.user_id);
        if (preference?.push_enabled !== true) return false;
        switch (notification.notification_type) {
          case "booking_reminder":
          case "booking_update": return preference.booking_reminders !== false;
          case "new_message": return preference.message_updates !== false;
          case "payment_update": return preference.payment_updates !== false;
          case "gallery_update": return preference.gallery_updates !== false;
          case "storage_renewal":
          case "storage_grace": return preference.storage_renewal_reminders !== false;
          case "occasion_reminder": return preference.occasion_reminders === true;
          case "studio_news": return preference.marketing_messages === true;
          case "course_announcement": return preference.course_announcements !== false;
          case "lesson_reminder": return preference.lesson_reminders !== false;
          case "enrollment_update": return preference.enrollment_progress_updates !== false;
          case "course_completion": return preference.course_completion_updates !== false;
          default: return false;
        }
      };
      const devicesByUser = new Map<string, any[]>();
      for (const device of deviceResult.data ?? []) {
        const current = devicesByUser.get(device.user_id) ?? [];
        current.push(device);
        devicesByUser.set(device.user_id, current);
      }
  
      const pendingPushes: { notification: any; device: any }[] = [];
      for (const notification of claimed) {
        const allowed = pushAllowed(notification);
        const devices = allowed ? (devicesByUser.get(notification.user_id) ?? []) : [];
        if (!devices.length) {
          const { error } = await db.from("studio_notifications").update({
            push_status: "suppressed",
            push_error: allowed ? "No registered device" : "Push notifications or this notification category are disabled"
          }).eq("id", notification.notification_id).eq("push_status", "sending");
          if (error) failures.push(error.message);
          continue;
        }
        for (const device of devices) pendingPushes.push({ notification, device });
      }
  
      const ticketResults = new Map<string, { ok: boolean; ticketId: string | null; errors: string[] }>();
      const chunks: typeof pendingPushes[] = [];
      for (let i = 0; i < pendingPushes.length; i += 100) chunks.push(pendingPushes.slice(i, i + 100));
      for (const chunk of chunks) {
        const messagesToSend = chunk.map(({ notification, device }) => ({
          to: device.expo_push_token,
          title: notification.title,
          body: notification.body,
          sound: "default",
          priority: "high",
          channelId: "default",
          data: { notification_id: notification.notification_id, notification_type: notification.notification_type, action_path: notification.action_path ?? "/" }
        }));
        try {
          const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
          const expoAccessToken = Deno.env.get("EXPO_ACCESS_TOKEN");
          if (expoAccessToken) headers.Authorization = `Bearer ${expoAccessToken}`;
          const response = await fetch("https://exp.host/--/api/v2/push/send", {
            method: "POST", headers, body: JSON.stringify(messagesToSend)
          });
          const payload = await response.json().catch(() => null);
          const tickets = Array.isArray(payload?.data) ? payload.data : [];
          if (!response.ok || tickets.length !== chunk.length) {
            const reason = "Expo Push service did not return a complete ticket response";
            for (const { notification } of chunk) {
              const state = ticketResults.get(notification.notification_id) ?? { ok: false, ticketId: null, errors: [] };
              state.errors.push(reason);
              ticketResults.set(notification.notification_id, state);
            }
            continue;
          }
          for (let i = 0; i < chunk.length; i++) {
            const { notification, device } = chunk[i];
            const ticket = tickets[i];
            const state = ticketResults.get(notification.notification_id) ?? { ok: false, ticketId: null, errors: [] };
            if (ticket?.status === "ok") {
              state.ok = true;
              state.ticketId = state.ticketId ?? (typeof ticket.id === "string" ? ticket.id : null);
            } else {
              const reason = String(ticket?.message ?? ticket?.details?.error ?? "Push delivery was rejected");
              state.errors.push(reason);
              if (ticket?.details?.error === "DeviceNotRegistered") {
                const { error } = await db.from("studio_push_devices").update({ enabled: false }).eq("id", device.id);
                if (error) failures.push(error.message);
              }
            }
            ticketResults.set(notification.notification_id, state);
          }
        } catch {
          for (const { notification } of chunk) {
            const state = ticketResults.get(notification.notification_id) ?? { ok: false, ticketId: null, errors: [] };
            state.errors.push("Could not reach Expo Push service");
            ticketResults.set(notification.notification_id, state);
          }
        }
      }
  
      for (const notification of claimed) {
        if (!pushAllowed(notification) || !(devicesByUser.get(notification.user_id)?.length)) continue;
        const state = ticketResults.get(notification.notification_id);
        const pushStatus = state?.ok ? "sent" : "failed";
        const { error } = await db.from("studio_notifications").update({
          push_status: pushStatus,
          push_sent_at: state?.ok ? now.toISOString() : null,
          push_ticket_id: state?.ticketId ?? null,
          push_error: state?.errors.join("; ").slice(0, 500) || null
        }).eq("id", notification.notification_id).eq("push_status", "sending");
        if (error) failures.push(error.message);
      }
    }
  }

  return reply({ created, errors: failures.length, details: failures.slice(0, 10), processed_at: now.toISOString() }, failures.length ? 207 : 200);
});
