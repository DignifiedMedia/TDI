import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: cors });

  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) return Response.json({ error: "Authentication required" }, { status: 401, headers: cors });
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return Response.json({ error: "Gallery service is not configured" }, { status: 503 });

    const userClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await userClient.auth.getUser(jwt);
    if (authError || !auth.user) return Response.json({ error: "Invalid session" }, { status: 401 });
    const input = await req.json().catch(() => ({}));
    const galleryId = typeof input.gallery_id === "string" ? input.gallery_id : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(galleryId)) {
      return Response.json({ error: "A valid gallery_id is required" }, { status: 400, headers: cors });
    }

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: gallery, error: galleryError } = await admin.from("galleries").select("id,client_id").eq("id", galleryId).maybeSingle();
    if (galleryError || !gallery) return Response.json({ error: "Gallery not found" }, { status: 404, headers: cors });

    const isOwner = gallery.client_id === auth.user.id;
    let isStaff = false;
    if (!isOwner) {
      const { data: memberships, error } = await admin.from("staff_memberships")
        .select("role,can_view_studio_photos").eq("user_id", auth.user.id).eq("brand", "studio");
      if (error) throw error;
      isStaff = (memberships ?? []).some((m) =>
        ["owner", "manager", "photographer", "editor"].includes(m.role) &&
        (m.role === "owner" || m.role === "manager" || m.can_view_studio_photos === true)
      );
    }
    if (!isOwner && !isStaff) return Response.json({ error: "You are not allowed to view this gallery" }, { status: 403, headers: cors });

    const { data: photos, error: photosError } = await admin.from("photos")
      .select("id,storage_path,preview_path,created_at").eq("gallery_id", galleryId)
      .order("created_at", { ascending: true });
    if (photosError) throw photosError;

    const results = await Promise.all((photos ?? []).map(async (photo) => {
      if (isStaff) {
        const { data, error } = await admin.storage.from("studio-galleries").createSignedUrl(photo.storage_path, 300);
        if (error) throw error;
        return { id: photo.id, created_at: photo.created_at, url: data.signedUrl, preview_url: data.signedUrl, expires_in: 300 };
      }
      if (!photo.preview_path) {
        return { id: photo.id, created_at: photo.created_at, preview_url: null, original_locked: true, expires_in: 0 };
      }
      const { data, error } = await admin.storage.from("studio-galleries").createSignedUrl(photo.preview_path, 300);
      if (error) throw error;
      return { id: photo.id, created_at: photo.created_at, preview_url: data.signedUrl, original_locked: true, expires_in: 300 };
    }));

    return Response.json({ gallery_id: galleryId, photos: results }, { headers: { ...cors, "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("gallery-access error", error);
    return Response.json({ error: "Unable to retrieve gallery" }, { status: 500, headers: cors });
  }
});
