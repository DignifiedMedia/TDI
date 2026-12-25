-- Publish scheduled Dignified Media admin posts automatically.
-- The update fires the existing announcement trigger from
-- 20261225185000_studio_staff_notifications.sql. That trigger creates customer
-- studio_news inbox/push notifications only for customers who opted into marketing messages.
-- Source-controlled only: validate on a non-production database before production rollout.

create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.publish_due_studio_feed_posts()
returns table(published_count integer, archived_count integer)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  -- Expire content first. A post whose display window has already ended must never
  -- briefly publish or send an announcement notification.
  update public.feed_posts
  set status = 'archived',
      is_featured = false,
      updated_at = v_now
  where brand::text = 'studio'
    and source = 'admin'
    and status in ('published', 'scheduled')
    and publish_until is not null
    and publish_until <= v_now;
  get diagnostics archived_count = row_count;

  -- Only moderator-created studio posts are eligible. Client submissions must pass
  -- the normal review flow and cannot be published by this scheduler.
  update public.feed_posts
  set status = 'published',
      published_at = v_now,
      updated_at = v_now
  where brand::text = 'studio'
    and source = 'admin'
    and status = 'scheduled'
    and scheduled_at is not null
    and scheduled_at <= v_now
    and (publish_until is null or publish_until > v_now);
  get diagnostics published_count = row_count;

  return next;
end;
$function$;

revoke all on function public.publish_due_studio_feed_posts()
  from public, anon, authenticated;

comment on function public.publish_due_studio_feed_posts() is
  'Cron-only publisher for due Dignified Media admin posts; archives expired posts before publishing.';

do $schedule$
begin
  if not exists (
    select 1
    from cron.job
    where jobname = 'dignified-media-publish-scheduled-feed'
  ) then
    perform cron.schedule(
      'dignified-media-publish-scheduled-feed',
      '* * * * *',
      'select public.publish_due_studio_feed_posts();'
    );
  end if;
end;
$schedule$;
