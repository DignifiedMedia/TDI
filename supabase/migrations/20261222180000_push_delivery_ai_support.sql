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
set sender_kind=case when m.sender_id=c.client_id then 'customer' else 'staff' end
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
    and exists(select 1 from public.conversations c
      where c.id=conversation_id and c.client_id=(select auth.uid()) and c.brand='studio')
  );

drop policy if exists messages_staff_create on public.messages;
create policy messages_staff_create on public.messages
  for insert to authenticated with check (
    sender_id=(select auth.uid()) and sender_kind='staff'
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
