import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const BUCKET = "studio-event-uploads";
const MAX_BYTES = 15 * 1024 * 1024;
const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const hex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer)).map(value => value.toString(16).padStart(2, "0")).join("");
const hashToken = async (value: string) =>
  hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));

const detectImageType = (bytes: Uint8Array): string | null => {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
      new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP") return "image/webp";
  if (bytes.length >= 16 && new TextDecoder().decode(bytes.slice(4, 8)) === "ftyp") {
    const brands = new TextDecoder().decode(bytes.slice(8, 32)).toLowerCase();
    if (/(heic|heix|hevc|hevx)/.test(brands)) return "image/heic";
    if (/(mif1|msf1|heif)/.test(brands)) return "image/heif";
  }
  return null;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return reply({ error: "Event gallery is not configured" }, 503);

    const input = await req.json().catch(() => ({}));
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const action = typeof input.action === "string" ? input.action : "";

    const getEvent = async (token: unknown) => {
      if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) return null;
      const { data, error } = await admin.from("studio_event_galleries")
        .select("id,title,upload_closes_at,uploads_enabled,max_uploads")
        .eq("token_hash", await hashToken(token)).maybeSingle();
      if (error) throw error;
      return data;
    };

    if (action === "access") {
      const event = await getEvent(input.token);
      if (!event) return reply({ error: "This event link is invalid or has been revoked" }, 404);
      const uploadsOpen = event.uploads_enabled && new Date(event.upload_closes_at).getTime() > Date.now();
      return reply({
        title: event.title,
        upload_closes_at: event.upload_closes_at,
        uploads_open: uploadsOpen,
        max_uploads: event.max_uploads,
      });
    }

    if (action === "prepare_upload" || action === "complete_upload") {
      const event = await getEvent(input.token);
      if (!event) return reply({ error: "This event link is invalid or has been revoked" }, 404);

      if (action === "prepare_upload") {
        if (input.consent !== true) return reply({ error: "Guest upload consent is required" }, 400);
        const guestName = typeof input.guest_name === "string" ? input.guest_name.trim() : "";
        const contentType = typeof input.content_type === "string" ? input.content_type.toLowerCase() : "";
        const size = Number(input.file_size_bytes);
        if (guestName.length < 2 || guestName.length > 80) return reply({ error: "Enter your name (2–80 characters)" }, 400);
        if (!Object.prototype.hasOwnProperty.call(MIME_EXTENSIONS, contentType)) return reply({ error: "Choose a supported image file" }, 400);
        if (!Number.isSafeInteger(size) || size < 1 || size > MAX_BYTES) return reply({ error: "Each image must be 15 MB or smaller" }, 400);
        if (!event.uploads_enabled || new Date(event.upload_closes_at).getTime() <= Date.now()) {
          return reply({ error: "Guest uploads for this event are closed" }, 410);
        }

        const path = event.id + "/" + crypto.randomUUID() + "." + MIME_EXTENSIONS[contentType];
        const consentAt = new Date().toISOString();
        const { data: intentId, error: reserveError } = await admin.rpc("reserve_studio_event_upload_intent", {
          p_event_id: event.id,
          p_object_path: path,
          p_guest_name: guestName,
          p_content_type: contentType,
          p_expected_size_bytes: size,
          p_consent_at: consentAt,
        });
        if (reserveError || !intentId) return reply({ error: reserveError?.message || "This event cannot accept another upload" }, 409);

        const { data: signed, error: signedError } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
        if (signedError || !signed?.token) {
          await admin.from("studio_event_upload_intents").delete().eq("id", intentId);
          return reply({ error: "Could not prepare a secure upload. Please try again." }, 503);
        }
        return reply({ path, upload_token: signed.token, intent_id: intentId });
      }

      const path = typeof input.path === "string" ? input.path : "";
      if (!path.startsWith(event.id + "/")) return reply({ error: "Invalid upload reference" }, 400);
      const { data: existing, error: existingError } = await admin.from("studio_event_guest_uploads")
        .select("id").eq("object_path", path).maybeSingle();
      if (existingError) throw existingError;
      if (existing) return reply({ status: "submitted", upload_id: existing.id });

      const { data: intent, error: intentError } = await admin.from("studio_event_upload_intents")
        .select("id,guest_name,content_type,expected_size_bytes,consent_at,expires_at,status")
        .eq("event_id", event.id).eq("object_path", path).maybeSingle();
      if (intentError || !intent || intent.status !== "issued" || new Date(intent.expires_at).getTime() <= Date.now()) {
        return reply({ error: "This upload session has expired. Please start again." }, 410);
      }

      const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(path);
      if (downloadError || !file) return reply({ error: "We could not verify the uploaded image. Please retry." }, 400);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const actualSize = bytes.byteLength;
      const actualType = detectImageType(bytes);
      if (actualSize < 1 || actualSize > MAX_BYTES ||
          actualSize !== Number(intent.expected_size_bytes) || actualType !== intent.content_type) {
        await admin.storage.from(BUCKET).remove([path]);
        return reply({ error: "The uploaded file is not a supported image or does not match its declared details." }, 400);
      }

      const { data: saved, error: saveError } = await admin.from("studio_event_guest_uploads").insert({
        event_id: event.id,
        intent_id: intent.id,
        guest_name: intent.guest_name,
        object_path: path,
        content_type: intent.content_type,
        file_size_bytes: actualSize,
        consent_at: intent.consent_at,
        status: "pending_review",
      }).select("id").single();
      if (saveError || !saved) {
        const { data: retry } = await admin.from("studio_event_guest_uploads").select("id").eq("object_path", path).maybeSingle();
        if (retry) return reply({ status: "submitted", upload_id: retry.id });
        return reply({ error: "The image arrived but could not be added to the review queue. Contact the studio." }, 500);
      }

      await admin.from("studio_event_upload_intents").update({ status: "completed", completed_at: new Date().toISOString() })
        .eq("id", intent.id).eq("status", "issued");
      return reply({ status: "submitted", upload_id: saved.id });
    }

    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!jwt) return reply({ error: "Authentication required" }, 401);
    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: "Bearer " + jwt } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error: authError } = await userClient.auth.getUser(jwt);
    if (authError || !auth.user) return reply({ error: "Invalid session" }, 401);

    const { data: memberships, error: membershipError } = await admin.from("staff_memberships")
      .select("role").eq("user_id", auth.user.id).eq("brand", "studio");
    if (membershipError) throw membershipError;
    const roles = (memberships || []).map(item => item.role);
    const canView = roles.some(role => ["owner", "manager", "photographer", "editor", "support_agent"].includes(role));
    const canReview = roles.some(role => ["owner", "manager", "editor"].includes(role));
    if (!canView) return reply({ error: "Studio staff access required" }, 403);

    if (action === "staff_list") {
      const { data: rows, error } = await admin.from("studio_event_guest_uploads")
        .select("id,event_id,guest_name,object_path,content_type,file_size_bytes,status,staff_note,created_at,event:studio_event_galleries(title)")
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      const uploads = await Promise.all((rows || []).map(async item => {
        const { data, error: signError } = await admin.storage.from(BUCKET).createSignedUrl(item.object_path, 300);
        return {
          id: item.id,
          event_id: item.event_id,
          event_title: (item.event as { title?: string } | null)?.title || "Studio event",
          guest_name: item.guest_name,
          content_type: item.content_type,
          file_size_bytes: item.file_size_bytes,
          status: item.status,
          staff_note: item.staff_note,
          created_at: item.created_at,
          preview_url: signError ? null : data?.signedUrl || null,
        };
      }));
      return reply({ uploads });
    }

    if (action === "review") {
      if (!canReview) return reply({ error: "Only studio owners, managers and editors can review guest uploads" }, 403);
      const uploadId = typeof input.upload_id === "string" ? input.upload_id : "";
      const status = input.decision === "approve" ? "approved_for_editing" : input.decision === "reject" ? "rejected" : "";
      const note = typeof input.staff_note === "string" ? input.staff_note.trim() : "";
      if (!/^[0-9a-f-]{36}$/i.test(uploadId) || !status) return reply({ error: "Choose approve or reject for a valid upload" }, 400);
      if (note.length > 1200) return reply({ error: "Staff note must be 1,200 characters or fewer" }, 400);
      const { data: updated, error } = await admin.from("studio_event_guest_uploads").update({
        status,
        staff_note: note || null,
        moderated_by: auth.user.id,
        moderated_at: new Date().toISOString(),
      }).eq("id", uploadId).select("id").maybeSingle();
      if (error || !updated) return reply({ error: "The guest upload could not be updated" }, 404);
      return reply({ status });
    }

    return reply({ error: "Unsupported action" }, 400);
  } catch (error) {
    console.error("event-gallery failed", error);
    return reply({ error: "Unable to process this event gallery request" }, 500);
  }
});
