import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const secret = Deno.env.get("FEED_CRON_SECRET");
  if (!secret || request.headers.get("x-feed-cron-secret") !== secret) {
    return new Response("Unauthorized", { status: 401 });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return new Response("Server configuration missing", { status: 500 });

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const now = new Date().toISOString();

  const { data: scheduled, error: scheduleError } = await supabase
    .from("feed_posts")
    .update({ status: "published", published_at: now, updated_at: now })
    .eq("brand", "studio")
    .eq("status", "scheduled")
    .lte("scheduled_at", now)
    .select("id");

  if (scheduleError) return Response.json({ error: scheduleError.message }, { status: 500 });

  const { data: expired, error: expiryError } = await supabase
    .from("feed_posts")
    .update({ status: "archived", is_featured: false, updated_at: now })
    .eq("brand", "studio")
    .eq("status", "published")
    .not("publish_until", "is", null)
    .lte("publish_until", now)
    .select("id");

  if (expiryError) return Response.json({ error: expiryError.message }, { status: 500 });

  return Response.json({
    published: scheduled?.length ?? 0,
    archived: expired?.length ?? 0,
    processed_at: now
  });
});
