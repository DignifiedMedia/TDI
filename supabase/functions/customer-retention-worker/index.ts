import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = { "Access-Control-Allow-Origin": "application/json", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-retention-secret", "Access-Control-Allow-Methods": "POST, OPTIONS" };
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
    }, { onConflict: "dedupe_key", ignoreDuplicates: true });
    if (error) failures.push(error.message);
    else created++;
  }

  const { data: prefs, error: prefsError } = await db.from("studio_notification_preferences")
    .select("user_id,booking_reminders,gallery_updates,storage_renewal_reminders,occasion_reminders");
  if (prefsError) return reply({ error: "Could not load notification preferences" }, 500);
  const preferenceByUser = new Map((prefs ?? []).map(p => [p.user_id, p]));

  const { data: bookings, error: bookingError } = await db.from("bookings")
    .select("id,client_id,starts_at,status").eq("brand", "studio")
    .in("status", ["confirmed"]).gte("starts_at", new Date(now.getTime() + 23 * 3600000).toISOString())
    .lte("starts_at", new Date(now.getTime() + 25 * 3600000).toISOString()).limit(500);
  if (bookingError) failures.push(bookingError.message);
  for (const b of bookings ?? []) {
    if (preferenceByUser.get(b.client_id)?.booking_reminders === false) continue;
    await enqueue({ user_id: b.client_id, notification_type: "booking_reminder", title: "Your studio session is tomorrow", body: "Your confirmed Dignified Media session is coming up. Open your booking for the details.", dedupe_key: `booking:${b.id}:24h`, action_path: "/studio" });
  }

  const { data: subs, error: subError } = await db.from("storage_subscriptions")
    .select("id,user_id,ends_at,status,grace_ends_at").in("status", ["active","grace_period"]).limit(1000);
  if (subError) failures.push(subError.message);
  for (const sub of subs ?? []) {
    if (preferenceByUser.get(sub.user_id)?.storage_renewal_reminders === false) continue;
    const end = new Date(sub.ends_at);
    const daysLeft = Math.ceil((end.getTime() - now.getTime()) / day);
    if (sub.status === "active" && [7, 3, 1].includes(daysLeft)) {
      await enqueue({ user_id: sub.user_id, notification_type: "storage_renewal", title: "Your photo storage plan is nearing renewal", body: `Your storage plan ends in ${daysLeft} day(s). Renew it in the app to keep your archive available.`, dedupe_key: `storage:${sub.id}:renew:${isoDate(end)}:${daysLeft}`, action_path: "/studio" });
    }
    if (sub.status === "active" && end.getTime() <= now.getTime()) {
      const graceEnd = new Date(end.getTime() + 7 * day).toISOString();
      const { error } = await db.from("storage_subscriptions").update({ status: "grace_period", grace_ends_at: graceEnd }).eq("id", sub.id).eq("status", "active");
      if (error) failures.push(error.message);
      await enqueue({ user_id: sub.user_id, notification_type: "storage_grace", title: "Your storage plan is in its grace period", body: "Your plan has ended. Renew within the grace period to maintain uninterrupted archive access. Your stored media is not automatically deleted.", dedupe_key: `storage:${sub.id}:grace`, action_path: "/studio" });
    }
    if (sub.status === "grace_period" && sub.grace_ends_at && new Date(sub.grace_ends_at).getTime() <= now.getTime()) {
      const { error } = await db.from("storage_subscriptions").update({ status: "expired" }).eq("id", sub.id).eq("status", "grace_period");
      if (error) failures.push(error.message);
      await enqueue({ user_id: sub.user_id, notification_type: "storage_grace", title: "Your storage subscription has expired", body: "Your subscription is now expired. Contact the studio to restore a plan. Your stored media has not been deleted.", dedupe_key: `storage:${sub.id}:expired`, action_path: "/studio" });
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
    await enqueue({ user_id: item.user_id, notification_type: "occasion_reminder", title: `${item.title} is coming up`, body: "A special occasion is approaching. It could be the perfect time to plan a portrait or celebration session with Dignified Media.", dedupe_key: `occasion:${item.id}:${isoDate(next)}`, action_path: "/studio" });
  }

  return reply({ created, errors: failures.length, details: failures.slice(0, 10), processed_at: now.toISOString() }, failures.length ? 207 : 200);
});
