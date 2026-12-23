import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
});
const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer)).map(value => value.toString(16).padStart(2, "0")).join("");
const hashToken = async (value: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return reply({ error: "Gallery sharing is not configured" }, 503);
    const input = await req.json().catch(() => ({}));
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

    if (input.action === "access") {
      const token = typeof input.token === "string" ? input.token : "";
      if (!/^[a-f0-9]{64}$/i.test(token)) return reply({ error: "This gallery link is invalid" }, 400);
      const { data: share, error: shareError } = await admin.from("share_links")
        .select("id,gallery_id,expires_at,revoked_at").eq("token_hash", await hashToken(token)).maybeSingle();
      if (shareError || !share || share.revoked_at || (share.expires_at && new Date(share.expires_at).getTime() <= Date.now())) {
        return reply({ error: "This gallery link has expired or been revoked" }, 404);
      }
      const { data: gallery, error: galleryError } = await admin.from("galleries")
        .select("id,title,delivered_at").eq("id", share.gallery_id).maybeSingle();
      if (galleryError || !gallery || !gallery.delivered_at) return reply({ error: "This gallery is not available for sharing" }, 404);
      const { data: rows, error: photosError } = await admin.from("photos")
        .select("id,preview_path").eq("gallery_id", gallery.id).order("created_at", { ascending: true });
      if (photosError) throw photosError;
      const photos = await Promise.all((rows || []).map(async photo => {
        if (!photo.preview_path) return { id: photo.id, preview_url: null };
        const { data, error } = await admin.storage.from("studio-galleries").createSignedUrl(photo.preview_path, 300);
        if (error) throw error;
        return { id: photo.id, preview_url: data.signedUrl };
      }));
      return reply({ title: gallery.title, photos, expires_at: share.expires_at });
    }

    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!jwt) return reply({ error: "Authentication required" }, 401);
    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: "Bearer " + jwt } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: auth, error: authError } = await userClient.auth.getUser(jwt);
    if (authError || !auth.user) return reply({ error: "Invalid session" }, 401);

    if (input.action === "create") {
      const galleryId = typeof input.gallery_id === "string" ? input.gallery_id : "";
      const hours = Number(input.expires_in_hours || 72);
      if (!/^[0-9a-f-]{36}$/i.test(galleryId)) return reply({ error: "A valid gallery is required" }, 400);
      if (!Number.isInteger(hours) || hours < 1 || hours > 720) return reply({ error: "Link expiry must be between 1 and 720 hours" }, 400);
      const { data: gallery, error: galleryError } = await admin.from("galleries")
        .select("id,client_id,delivered_at").eq("id", galleryId).maybeSingle();
      if (galleryError || !gallery || gallery.client_id !== auth.user.id || !gallery.delivered_at) return reply({ error: "Delivered gallery not found for this account" }, 404);
      const random = new Uint8Array(32);
      crypto.getRandomValues(random);
      const token = hex(random.buffer);
      const expiresAt = new Date(Date.now() + hours * 3600000).toISOString();
      const { data: saved, error: insertError } = await admin.from("share_links").insert({
        gallery_id: galleryId, token_hash: await hashToken(token), expires_at: expiresAt, created_by: auth.user.id
      }).select("id").single();
      if (insertError || !saved) return reply({ error: "Could not create a gallery link" }, 500);
      return reply({ share_id: saved.id, deep_link: "dignified://shared-gallery/" + token, expires_at: expiresAt });
    }

    if (input.action === "revoke") {
      const shareId = typeof input.share_id === "string" ? input.share_id : "";
      const { data: link, error: lookupError } = await admin.from("share_links").select("id,gallery_id").eq("id", shareId).maybeSingle();
      if (lookupError || !link) return reply({ error: "Gallery link not found" }, 404);
      const { data: gallery } = await admin.from("galleries").select("client_id").eq("id", link.gallery_id).maybeSingle();
      if (gallery?.client_id !== auth.user.id) return reply({ error: "You cannot revoke this gallery link" }, 403);
      const { error } = await admin.from("share_links").update({ revoked_at: new Date().toISOString() }).eq("id", shareId);
      if (error) return reply({ error: "Could not revoke the gallery link" }, 500);
      return reply({ status: "revoked" });
    }
    return reply({ error: "Unsupported action" }, 400);
  } catch (error) {
    console.error("gallery-sharing failed", error);
    return reply({ error: "Unable to process gallery sharing request" }, 500);
  }
});
