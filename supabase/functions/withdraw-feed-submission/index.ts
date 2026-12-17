import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const authorization = request.headers.get("Authorization");
  if (!authorization) return new Response("Unauthorized", { status: 401 });
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return new Response("Server configuration missing", { status: 500 });

  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return new Response("Unauthorized", { status: 401 });

  const { submission_id } = await request.json();
  if (typeof submission_id !== "string") return new Response("submission_id is required", { status: 400 });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: submission, error: submissionError } = await admin.from("feed_submissions")
    .select("id,post_id,submitted_by,consent_withdrawn_at")
    .eq("id", submission_id).eq("submitted_by", authData.user.id).maybeSingle();
  if (submissionError) return Response.json({ error: submissionError.message }, { status: 500 });
  if (!submission || submission.consent_withdrawn_at) return new Response("Submission not found or already withdrawn", { status: 404 });

  const { data: media, error: mediaError } = await admin.from("feed_media").select("storage_path").eq("post_id", submission.post_id);
  if (mediaError) return Response.json({ error: mediaError.message }, { status: 500 });

  const publicPaths = (media ?? []).filter(x => x.storage_path.startsWith("client-approved/") || x.storage_path.startsWith("studio/")).map(x => x.storage_path);
  const privatePaths = (media ?? []).filter(x => !publicPaths.includes(x.storage_path)).map(x => x.storage_path);
  const removals = await Promise.all([
    publicPaths.length ? admin.storage.from("feed-media").remove(publicPaths) : Promise.resolve({ error: null }),
    privatePaths.length ? admin.storage.from("feed-submissions").remove(privatePaths) : Promise.resolve({ error: null })
  ]);
  const removalError = removals.find(x => x.error)?.error;
  if (removalError) return Response.json({ error: removalError.message }, { status: 500 });

  const { error: auditError } = await admin.from("feed_submissions").update({ consent_withdrawn_at: new Date().toISOString() }).eq("id", submission.id);
  if (auditError) return Response.json({ error: auditError.message, media_deleted: true }, { status: 500 });
  const { error: postError } = await admin.from("feed_posts").update({ status: "removed", is_featured: false, updated_at: new Date().toISOString() }).eq("id", submission.post_id);
  if (postError) return Response.json({ error: postError.message, media_deleted: true }, { status: 500 });
  const { error: metadataError } = await admin.from("feed_media").delete().eq("post_id", submission.post_id);
  if (metadataError) return Response.json({ error: metadataError.message, removed_from_feed: true }, { status: 500 });

  return Response.json({ success: true, removed_from_public_feed: true, deleted_media: publicPaths.length + privatePaths.length });
});
