-- Native push delivery and AI-assisted studio support.
-- Push tokens are private and registered through auth-checked RPCs.
-- AI messages are generated server-side only; no client can impersonate an assistant reply.

alter table public.studio_notification_preferences
  add column if not exists push_enabled boolean not null default false,
  add column if not exists message_updates boolean not null default true,
  add column if not exists payment_updates boolean not null default true;

alter table public.studio_notifications
  add column if not exists push_status text not null default 'pending',
  add column if not exists push_attempts integer not null default 0,
  add column if not exists push_last_attempt_at timestamptz,
  add column if not exists push_sent_at timestamptz,
  add column if not exists push_ticket_id text,
  add column if not exists push_error text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='studio_notifications_push_status_check') then
    alter table public.studio_notifications add constraint studio_notifications_push_status_check
      check (push_status in ('pending','sending','sent','failed','suppressed'));
  end if;
  if not exists (select 1 from pg_constraint where conname='studio_notifications_push_attempts_check') then
    alter table public.studio_notifications add constraint studio_notifications_push_attempts_check
      check (push_attempts between 0 and 5);
  end if;
end $$;

-- Do not push historical inbox items when native delivery is first enabled.
update public.studio_notifications
set push_status='suppressed',push_error='Created before native push delivery was enabled'
where push_status='pending';

create index if not exists studio_notifications_push_queue_idx
  on public.studio_notifications(scheduled_for,created_at)
  where push_status in ('pending','failed');

create table if not exists public.studio_push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null check (platform in ('ios','android')),
  device_name text,
  enabled boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists studio_push_devices_user_enabled_idx
  on public.studio_push_devices(user_id) where enabled;

alter table public.studio_push_devices enable row level security;
revoke all on public.studio_push_devices from public, anon, authenticated;

create or replace function public.register_studio_push_device(
  p_expo_push_token text,
  p_platform text,
  p_device_name text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  device_id uuid;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if p_expo_push_token is null or length(p_expo_push_token)>255
    or p_expo_push_token !~ '^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$' then
    raise exception 'Invalid Expo push token';
  end if;
  if p_platform not in ('ios','android') then raise exception 'Unsupported push platform'; end if;
  if p_device_name is not null and length(p_device_name)>120 then raise exception 'Device name is too long'; end if;

  insert into public.studio_push_devices(user_id,expo_push_token,platform,device_name,enabled,last_seen_at)
  values(actor,p_expo_push_token,p_platform,nullif(btrim(p_device_name),''),true,now())
  on conflict (expo_push_token) do update
    set user_id=excluded.user_id,platform=excluded.platform,device_name=excluded.device_name,
        enabled=true,last_seen_at=now()
  returning id into device_id;
  return device_id;
end;
$$;
revoke all on function public.register_studio_push_device(text,text,text) from public, anon;
grant execute on function public.register_studio_push_device(text,text,text) to authenticated;

create or replace function public.unregister_studio_push_device(p_expo_push_token text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  removed integer;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  delete from public.studio_push_devices
    where user_id=actor and expo_push_token=p_expo_push_token;
  get diagnostics removed = row_count;
  return removed>0;
end;
$$;
revoke all on function public.unregister_studio_push_device(text) from public, anon;
grant execute on function public.unregister_studio_push_device(text) to authenticated;

-- Claim queue rows atomically so concurrent worker invocations cannot send duplicates.
create or replace function public.claim_studio_push_notifications(p_limit integer default 100)
returns table(notification_id uuid,user_id uuid,title text,body text,action_path text,push_attempts integer)
language plpgsql security definer set search_path = ''
as $$
begin
  return query
  with candidates as (
    select n.id from public.studio_notifications n
    where n.scheduled_for<=now() and n.push_status in ('pending','failed') and n.push_attempts<5
    order by n.scheduled_for,n.created_at
    for update skip locked
    limit least(greatest(coalesce(p_limit,100),1),100)
  )
  update public.studio_notifications n
    set push_status='sending',push_attempts=n.push_attempts+1,
        push_last_attempt_at=now(),push_error=null
  from candidates c
  where n.id=c.id
  returning n.id,n.user_id,n.title,n.body,n.action_path,n.push_attempts;
end;
$$;
revoke all on function public.claim_studio_push_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_studio_push_notifications(integer) to service_role;

-- Distinguish assistant messages from staff messages and bind each AI response to one customer message.
alter table public.messages
  add column if not exists sender_kind text not null default 'customer',
  add column if not exists ai_reply_to uuid references public.messages(id) on delete set null,
  add column if not exists assistant_model text;

update public.messages m
set sender_kind=case when m.sender_id is null then 'system' when m.sender_id=c.client_id then 'customer' else 'staff' end
from public.conversations c
where c.id=m.conversation_id;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='messages_sender_kind_check') then
    alter table public.messages add constraint messages_sender_kind_check
      check (sender_kind in ('customer','staff','assistant','system'));
  end if;
end $$;
create unique index if not exists messages_ai_reply_once_uidx
  on public.messages(ai_reply_to) where ai_reply_to is not null;

drop policy if exists messages_create_own_conversation on public.messages;
create policy messages_create_own_conversation on public.messages
  for insert to authenticated with check (
    sender_id=(select auth.uid()) and sender_kind='customer'
    and ai_reply_to is null and assistant_model is null
    and exists(select 1 from public.conversations c
      where c.id=conversation_id and c.client_id=(select auth.uid()) and c.brand='studio')
  );

drop policy if exists messages_staff_create on public.messages;
create policy messages_staff_create on public.messages
  for insert to authenticated with check (
    sender_id=(select auth.uid()) and sender_kind='staff'
    and ai_reply_to is null and assistant_model is null
    and exists(select 1 from public.conversations c
      where c.id=conversation_id and c.brand='studio' and public.is_studio_operations_staff())
  );

create table if not exists public.studio_ai_support_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  usage_date date not null default (now() at time zone 'Africa/Lagos')::date,
  request_count integer not null default 0 check (request_count between 0 and 12),
  updated_at timestamptz not null default now(),
  primary key(user_id,usage_date)
);
alter table public.studio_ai_support_usage enable row level security;
revoke all on public.studio_ai_support_usage from public, anon, authenticated;

create or replace function public.consume_studio_ai_support_quota(p_user_id uuid,p_limit integer default 12)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  current_count integer;
begin
  if p_user_id is null or p_limit<1 or p_limit>12 then return false; end if;
  insert into public.studio_ai_support_usage(user_id,usage_date,request_count)
  values(p_user_id,(now() at time zone 'Africa/Lagos')::date,1)
  on conflict(user_id,usage_date) do update
    set request_count=public.studio_ai_support_usage.request_count+1,updated_at=now()
    where public.studio_ai_support_usage.request_count<p_limit
  returning request_count into current_count;
  return found;
end;
$$;
revoke all on function public.consume_studio_ai_support_quota(uuid,integer) from public, anon, authenticated;
grant execute on function public.consume_studio_ai_support_quota(uuid,integer) to service_role;

comment on table public.studio_push_devices is 'Private Expo push tokens. Tokens are only read by the trusted push worker and cannot be queried by customers.';
comment on table public.studio_ai_support_usage is 'Service-role-only daily quotas for AI-assisted Dignified Media support.';
comment on column public.messages.ai_reply_to is 'Customer message answered by this assistant response; unique to prevent duplicate replies.';

-- Inbox sources that can generate useful native push alerts.
alter table public.studio_notifications
  drop constraint if exists studio_notifications_notification_type_check;
alter table public.studio_notifications
  add constraint studio_notifications_notification_type_check
  check (notification_type in (
    'booking_reminder','booking_update','gallery_update','storage_renewal',
    'storage_grace','occasion_reminder','studio_news','new_message','payment_update'
  ));

create or replace function public.notify_studio_booking_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  notification_title text;
  notification_body text;
begin
  if new.brand <> 'studio' or new.status = old.status
    or new.status not in ('confirmed','ready','cancelled') then
    return new;
  end if;
  notification_title := case new.status
    when 'confirmed' then 'Your studio booking is confirmed'
    when 'ready' then 'Your studio session is marked ready'
    else 'Your studio booking was cancelled'
  end;
  notification_body := case new.status
    when 'confirmed' then 'The studio has confirmed your appointment. Open the app to review your session details.'
    when 'ready' then 'The studio has updated your shoot journey. Check your private gallery for delivery updates.'
    else 'The studio has updated your booking. Contact the team if you need help.'
  end;
  insert into public.studio_notifications(user_id,notification_type,title,body,action_path,dedupe_key)
  values(new.client_id,'booking_update',notification_title,notification_body,'/',format('booking:%s:status:%s',new.id,new.status))
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_studio_booking_status() from public, anon, authenticated;
drop trigger if exists studio_booking_status_notification on public.bookings;
create trigger studio_booking_status_notification
after update of status on public.bookings
for each row execute function public.notify_studio_booking_status();

create or replace function public.notify_studio_gallery_delivery()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op='UPDATE' and old.delivered_at is not null then return new; end if;
  if new.delivered_at is null then return new; end if;
  insert into public.studio_notifications(user_id,notification_type,title,body,action_path,dedupe_key)
  values(new.client_id,'gallery_update','Your private gallery is ready',
    'Your Dignified Media photographs have been delivered. Open the app to view your private gallery.',
    '/',format('gallery:%s:delivered',new.id))
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_studio_gallery_delivery() from public, anon, authenticated;
drop trigger if exists studio_gallery_delivery_notification on public.galleries;
create trigger studio_gallery_delivery_notification
after insert or update of delivered_at on public.galleries
for each row execute function public.notify_studio_gallery_delivery();

create or replace function public.notify_studio_support_reply()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  recipient uuid;
begin
  if new.sender_kind <> 'staff' or new.body is null then return new; end if;
  select c.client_id into recipient from public.conversations c
    where c.id=new.conversation_id and c.brand='studio';
  if recipient is null then return new; end if;
  insert into public.studio_notifications(user_id,notification_type,title,body,action_path,dedupe_key)
  values(recipient,'new_message',
    'The studio team replied',
    left(new.body,180), '/',format('support-message:%s',new.id))
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_studio_support_reply() from public, anon, authenticated;
drop trigger if exists studio_support_reply_notification on public.messages;
create trigger studio_support_reply_notification
after insert on public.messages
for each row execute function public.notify_studio_support_reply();

create or replace function public.notify_studio_payment_success()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op='UPDATE' and old.status='success' then return new; end if;
  if new.brand <> 'studio' or new.status <> 'success' then return new; end if;
  insert into public.studio_notifications(user_id,notification_type,title,body,action_path,dedupe_key)
  values(new.payer_id,'payment_update','Payment received',
    'Your Dignified Media payment has been verified. Open the app to review your receipt.',
    '/',format('payment:%s:success',new.id))
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_studio_payment_success() from public, anon, authenticated;
drop trigger if exists studio_payment_success_notification on public.payments;
create trigger studio_payment_success_notification
after insert or update of status on public.payments
for each row execute function public.notify_studio_payment_success();

-- A live support inbox should sort by the most recent reply, not conversation creation time.
alter table public.conversations
  add column if not exists last_message_at timestamptz not null default now();
update public.conversations c
set last_message_at=coalesce(
  (select max(m.created_at) from public.messages m where m.conversation_id=c.id),
  c.created_at
);
create index if not exists studio_conversations_last_message_idx
  on public.conversations(brand,last_message_at desc);

create or replace function public.touch_studio_conversation_last_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.conversations
    set last_message_at=new.created_at
    where id=new.conversation_id and brand='studio';
  return new;
end;
$$;
revoke all on function public.touch_studio_conversation_last_message() from public, anon, authenticated;
drop trigger if exists studio_conversation_last_message_touch on public.messages;
create trigger studio_conversation_last_message_touch
after insert on public.messages
for each row execute function public.touch_studio_conversation_last_message();

-- The server-side Edge Functions use service_role for private queue/device/chat operations.
grant select, insert, update on public.messages to service_role;
grant select, update on public.conversations to service_role;
grant select, insert, update on public.studio_notifications to service_role;
grant select, insert, update, delete on public.studio_push_devices to service_role;
grant select, insert, update on public.studio_ai_support_usage to service_role;

create or replace function public.notify_studio_commerce_order_paid()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  payment_title text;
  payment_body text;
begin
  if tg_op='UPDATE' and old.status='paid' then return new; end if;
  if new.status <> 'paid' or new.order_type not in ('archive_retrieval','storage_subscription') then
    return new;
  end if;
  payment_title := case new.order_type
    when 'storage_subscription' then 'Your photo storage payment is verified'
    else 'Your archive retrieval payment is verified'
  end;
  payment_body := case new.order_type
    when 'storage_subscription' then 'Your Dignified Media storage plan payment has been verified. Open your account to review the subscription.'
    else 'Your archive retrieval payment has been verified. The studio team will continue processing your request.'
  end;
  insert into public.studio_notifications(user_id,notification_type,title,body,action_path,dedupe_key)
  values(new.user_id,'payment_update',payment_title,payment_body,'/',
    format('commerce-order:%s:paid',new.id))
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_studio_commerce_order_paid() from public, anon, authenticated;
drop trigger if exists studio_commerce_order_paid_notification on public.commerce_orders;
create trigger studio_commerce_order_paid_notification
after insert or update of status on public.commerce_orders
for each row execute function public.notify_studio_commerce_order_paid();
