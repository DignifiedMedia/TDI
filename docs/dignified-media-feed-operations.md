# Dignified Media feed operations

## Supabase rollout

Apply migrations in order in the intended Supabase project:

1. `20261217050000_dignified_media_feed.sql`
2. `20261217070000_dignified_media_feed_management.sql`

The first migration creates the studio feed, private client submission bucket and baseline policies. The second adds configurable sections, moderated comments, analytics, consent withdrawal metadata, publication windows and stricter public-read rules.

Do not expose private client galleries through either feed bucket. Client contributions are uploaded only to `feed-submissions`; the moderation workspace copies approved files to `feed-media`.

## Edge Functions

Deploy both functions after migrations:

- `process-feed-schedule`
- `withdraw-feed-submission`

Set the following server-side secrets for the functions:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` (withdrawal function only)
- `SUPABASE_SERVICE_ROLE_KEY`
- `FEED_CRON_SECRET` (scheduler only)

Never place the service-role key or cron secret in the Android app or browser client.

## Scheduled publishing and expiry

The scheduler endpoint requires a POST request with the header `x-feed-cron-secret` matching `FEED_CRON_SECRET`. Configure Supabase Cron (or an external scheduler) to call the deployed `process-feed-schedule` function every five minutes. The function publishes due scheduled studio posts and archives posts whose `publish_until` has passed.

Scheduling is not active until the function is deployed, secrets are configured and the recurring invocation is installed.

## Client consent withdrawal

The app calls `withdraw-feed-submission` with the signed-in user's access token. The function verifies ownership, marks the contribution removed, records the consent withdrawal and deletes its public feed media and any remaining private submission media.

## Admin permissions

The feed workspace requires a signed-in user with a `staff_memberships` row for brand `studio` and role `owner` or `manager`. Keep this permission check server-enforced by RLS; the browser-side check is only a user experience guard.

## Rollout verification checklist

- Verify public users can read only published, public, in-window studio posts.
- Verify pending submissions and private media cannot be read anonymously.
- Verify client users cannot publish, feature, edit or approve posts.
- Verify moderators can approve, reject and request changes.
- Verify withdrawing consent removes public media, not only the database post.
- Verify scheduled posts publish only after the cron worker runs.
- Verify expiry archives posts and clears their featured flag.
- Verify private delivered galleries remain in their existing private storage bucket.
