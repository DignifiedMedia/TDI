-- Give each signed-in customer a row-level-secure inbox read state.
-- Marking read is still performed by the existing owner-checked RPC
-- public.mark_studio_notification_read(uuid).

drop policy if exists studio_notifications_mark_own on public.studio_notifications;
create policy studio_notifications_mark_own on public.studio_notifications
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

grant update (read_at) on public.studio_notifications to authenticated;
