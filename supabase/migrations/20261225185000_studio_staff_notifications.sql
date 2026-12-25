-- Dignified Media staff inbox and opted-in customer announcement alerts.
-- Source-controlled only: validate on a non-production database before deployment.

create table if not exists public.studio_staff_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  notification_type text not null check (notification_type in ('booking','payment','message','announcement')),
  title text not null check (length(title) between 1 and 120),
  body text not null check (length(body) between 1 and 600),
  action_path text,
  reference_id uuid,
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint studio_staff_notifications_user_dedupe_key unique (user_id,dedupe_key)
);

create index if not exists studio_staff_notifications_user_created_idx
  on public.studio_staff_notifications(user_id,created_at desc);
create index if not exists studio_staff_notifications_unread_idx
  on public.studio_staff_notifications(user_id,created_at desc) where read_at is null;

alter table public.studio_staff_notifications enable row level security;
revoke all on table public.studio_staff_notifications from public,anon,authenticated;
grant select on table public.studio_staff_notifications to authenticated;
grant update (read_at) on table public.studio_staff_notifications to authenticated;

create policy studio_staff_notifications_read_own on public.studio_staff_notifications
for select to authenticated
using (
  user_id=(select auth.uid())
  and public.has_studio_staff_role(array['owner','manager','photographer','editor','support_agent','moderator','finance']::text[])
);

create policy studio_staff_notifications_mark_own on public.studio_staff_notifications
for update to authenticated
using (
  user_id=(select auth.uid())
  and public.has_studio_staff_role(array['owner','manager','photographer','editor','support_agent','moderator','finance']::text[])
)
with check (
  user_id=(select auth.uid())
  and public.has_studio_staff_role(array['owner','manager','photographer','editor','support_agent','moderator','finance']::text[])
);

-- Trigger-only helper. Recipients always come from trusted studio memberships.
create or replace function public.create_studio_staff_notification(
  p_notification_type text,
  p_title text,
  p_body text,
  p_action_path text,
  p_reference_id uuid,
  p_dedupe_key text,
  p_roles text[],
  p_extra_recipient uuid default null
)
returns void language plpgsql security definer set search_path=''
as $function$
begin
  if p_notification_type not in ('booking','payment','message','announcement')
    or nullif(btrim(coalesce(p_title,'')),'') is null
    or nullif(btrim(coalesce(p_body,'')),'') is null
    or nullif(btrim(coalesce(p_dedupe_key,'')),'') is null then
    return;
  end if;

  insert into public.studio_staff_notifications(
    user_id,notification_type,title,body,action_path,reference_id,dedupe_key
  )
  select recipients.user_id,p_notification_type,left(btrim(p_title),120),left(btrim(p_body),600),
    p_action_path,p_reference_id,p_dedupe_key
  from (
    select sm.user_id from public.staff_memberships sm
      where sm.brand::text='studio' and sm.role::text=any(coalesce(p_roles,'{}'::text[]))
    union
    select sm.user_id from public.staff_memberships sm
      where p_extra_recipient is not null and sm.user_id=p_extra_recipient and sm.brand::text='studio'
  ) recipients
  on conflict (user_id,dedupe_key) do nothing;
end;
$function$;

revoke all on function public.create_studio_staff_notification(text,text,text,text,uuid,text,text[],uuid)
  from public,anon,authenticated;

create or replace function public.notify_studio_staff_new_booking()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
  if new.brand::text <> 'studio' then return new; end if;
  perform public.create_studio_staff_notification(
    'booking','New studio booking received',
    'A customer has submitted a studio booking. Open bookings to review the session.',
    '/orders',new.id,format('booking:%s:created',new.id),
    array['owner','manager','support_agent']::text[],
    coalesce(new.assigned_photographer_id,new.assigned_photographer)
  );
  return new;
end;
$function$;
revoke all on function public.notify_studio_staff_new_booking() from public,anon,authenticated;
drop trigger if exists studio_staff_new_booking_notification on public.bookings;
create trigger studio_staff_new_booking_notification after insert on public.bookings
for each row execute function public.notify_studio_staff_new_booking();

create or replace function public.notify_studio_staff_payment_success()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
  if tg_op='UPDATE' and old.status::text='success' then return new; end if;
  if new.brand::text <> 'studio' or new.status::text <> 'success' then return new; end if;
  perform public.create_studio_staff_notification(
    'payment','Studio payment verified',
    'A Dignified Media payment has been verified. Open finance to review the payment record.',
    '/finance',new.id,format('payment:%s:success',new.id),
    array['owner','manager','finance']::text[]
  );
  return new;
end;
$function$;
revoke all on function public.notify_studio_staff_payment_success() from public,anon,authenticated;
drop trigger if exists studio_staff_payment_success_notification on public.payments;
create trigger studio_staff_payment_success_notification after insert or update of status on public.payments
for each row execute function public.notify_studio_staff_payment_success();

create or replace function public.notify_studio_staff_customer_message()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare
  conversation_brand text;
  assigned_user uuid;
begin
  if new.sender_kind <> 'customer' then return new; end if;
  select c.brand::text,c.assigned_staff into conversation_brand,assigned_user
  from public.conversations c where c.id=new.conversation_id;
  if conversation_brand <> 'studio' then return new; end if;
  perform public.create_studio_staff_notification(
    'message','New customer message',
    'A customer has sent a message. Open the support inbox to respond.',
    '/chats',new.conversation_id,format('message:%s:received',new.id),
    array['owner','manager','support_agent']::text[],assigned_user
  );
  return new;
end;
$function$;
revoke all on function public.notify_studio_staff_customer_message() from public,anon,authenticated;
drop trigger if exists studio_staff_customer_message_notification on public.messages;
create trigger studio_staff_customer_message_notification after insert on public.messages
for each row execute function public.notify_studio_staff_customer_message();

create or replace function public.notify_studio_announcement_subscribers()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare
  announcement_title text;
  announcement_body text;
begin
  if tg_op='UPDATE' and old.status='published' then return new; end if;
  if new.brand::text <> 'studio' or new.source <> 'admin' or new.post_type <> 'announcement'
    or new.status <> 'published' or new.visibility <> 'public' then
    return new;
  end if;

  perform public.create_studio_staff_notification(
    'announcement','A new studio announcement is live',
    'A new Dignified Media announcement has been published to the public feed.',
    '/feed',new.id,format('announcement:%s:published',new.id),
    array['owner','manager','moderator']::text[]
  );

  announcement_title:=left(coalesce(nullif(btrim(new.title),''),'New from Dignified Media'),120);
  announcement_body:=left(coalesce(nullif(btrim(new.caption),''),
    'A new announcement is available in the Dignified Media feed. Open the app to view it.'),600);

  -- Only customers who explicitly opted into marketing messages receive studio_news.
  insert into public.studio_notifications(user_id,notification_type,title,body,action_path,dedupe_key)
  select p.user_id,'studio_news',announcement_title,announcement_body,'/',
    format('studio-news:%s:user:%s',new.id,p.user_id)
  from public.studio_notification_preferences p
  where p.marketing_messages=true
  on conflict (dedupe_key) do nothing;

  return new;
end;
$function$;
revoke all on function public.notify_studio_announcement_subscribers() from public,anon,authenticated;
drop trigger if exists studio_announcement_subscriber_notification on public.feed_posts;
create trigger studio_announcement_subscriber_notification after insert or update of status on public.feed_posts
for each row execute function public.notify_studio_announcement_subscribers();

comment on table public.studio_staff_notifications is
  'Private in-app alerts for Dignified Media staff. Each staff member can read only their own alerts and update only read_at.';
