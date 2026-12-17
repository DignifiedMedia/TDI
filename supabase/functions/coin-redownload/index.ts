import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) return reply({ error: "Authentication required" }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return reply({ error: "Service is not configured" }, 503);

    const userClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await userClient.auth.getUser(jwt);
    if (authError || !auth.user) return reply({ error: "Invalid session" }, 401);
    const input = await req.json().catch(() => ({}));
    const photoId = typeof input.photo_id === "string" ? input.photo_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(photoId)) return reply({ error: "A valid photo_id is required" }, 400);

    const { data: redemption, error: redeemError } = await userClient.rpc("redeem_coins_for_photo", { p_photo_id: photoId });
    if (redeemError) {
      const insufficient = redeemError.message.toLowerCase().includes("not enough");
      return reply({ error: redeemError.message }, insufficient ? 409 : 400);
    }
    const row = Array.isArray(redemption) ? redemption[0] : redemption;
    if (!row) return reply({ error: "Could not unlock this photo" }, 500);

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: photo, error: photoError } = await admin.from("photos")
      .select("id,storage_path,galleries!inner(client_id,delivered_at)")
      .eq("id", photoId).eq("galleries.client_id", auth.user.id).not("galleries.delivered_at", "is", null).single();
    if (photoError || !photo) return reply({ error: "Delivered photo not found" }, 404);

    const { data: signed, error: signedError } = await admin.storage.from("studio-galleries").createSignedUrl(photo.storage_path, 300, { download: true });
    if (signedError || !signed) return reply({ error: "Could not create a secure download link" }, 502);
    return reply({ url: signed.signedUrl, expires_in: 300, coins_charged: row.coins_charged, wallet_balance: row.wallet_balance, already_unlocked: row.already_unlocked });
  } catch (error) {
    console.error("coin-redownload failed", error);
    return reply({ error: "Unable to prepare photo download" }, 500);
  }
});
