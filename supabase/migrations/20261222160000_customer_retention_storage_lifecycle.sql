-- Customer retention inbox, consent-led occasion reminders, and safe storage lifecycle.
-- No automatic Paystack debit and no destructive photo deletion are performed by this migration.

alter table public.storage_subscriptions
  drop constraint if exists storage_subscriptions_status_check;
alter table public.storage_subscriptions
  add constraint storage_subscriptions_status_check
  check (status in ('active','grace_period','expired','cancelled'));

alter table public.storage_subscriptions
  add column if not exists grace_ends_at timestamptz,
  add column if not exists last_renewal_reminder_at timestamptz;

create table if not exists public.studio_notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  booking_reminders boolean not null default true,
  gallery_updates boolean not null default true,
  storage_renewal_reminders boolean not null default true,
  occasion_reminders boolean not null default false,
  marketing_messages boolean not null default false,
  quiet_hours_start time,
  quiet_hours_end time,
  timezone text not null default 'Africa/Lagos',
  updated_at timestamptz not null default now(),
  check ((quiet_hours_start is null) = (quiet_hours_end is null))
);

create table if not exists public.studio_occasion_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  occasion_type text not null check (occasion_type in ('birthday','wedding_anniversary','personal_milestone','other')),
  title text not null check (length(btrim(title)) between 2 and 80),
  occasion_date date not null,
  repeat_annually boolean not null default true,
  reminder_days_before integer not null default 7 check (reminder_days_before between 0 and 30),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists studio_occasion_reminders_due_idx
  on public.studio_occasion_reminders(active, occasion_date) where active;

create table if not exists public.studio_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  notification_type text not null check (notification_type in ('booking_reminder','gallery_update','storage_renewal','storage_grace','occasion_reminder','studio_news')),
  title text not null check (length(title) between 1 and 120),
  body text not null check (length(body) between 1 and 600),
  action_path text,
  dedupe_key text not null unique,
  scheduled_for timestamptz not null default now(),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists studio_notifications_user_created_idx
  on public.studio_notifications(user_id, created_at desc);
create index if not exists studio_notifications_unread_idx
  on public.studio_notifications(user_id, created_at desc) where read_at is null;

alter table public.studio_notification_preferences enable row level security;
alter table public.studio_occasion_reminders enable row level security;
alter table public.studio_notifications enable row level security;

drop policy if exists studio_notification_preferences_read_own on public.studio_notification_preferences;
create policy studio_notification_preferences_read_own on public.studio_notification_preferences
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists studio_notification_preferences_insert_own on public.studio_notification_preferences;
create policy studio_notification_preferences_insert_own on public.studio_notification_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists studio_notification_preferences_update_own on public.studio_notification_preferences;
create policy studio_notification_preferences_update_own on public.studio_notification_preferences
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists studio_occasion_reminders_read_own on public.studio_occasion_reminders;
create policy studio_occasion_reminders_read_own on public.studio_occasion_reminders
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists studio_occasion_reminders_insert_own on public.studio_occasion_reminders;
create policy studio_occasion_reminders_insert_own on public.studio_occasion_reminders
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists studio_occasion_reminders_update_own on public.studio_occasion_reminders;
create policy studio_occasion_reminders_update_own on public.studio_occasion_reminders
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists studio_occasion_reminders_delete_own on public.studio_occasion_reminders;
create policy studio_occasion_reminders_delete_own on public.studio_occasion_reminders
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists studio_notifications_read_own on public.studio_notifications;
create policy studio_notifications_read_own on public.studio_notifications
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists studio_notifications_update_own on public.studio_notifications;
create policy studio_notifications_update_own on public.studio_notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.mark_studio_notification_read(p_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  changed integer;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  update public.studio_notifications
    set read_at = coalesce(read_at, now())
    where id = p_notification_id and user_id = actor;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.mark_studio_notification_read(uuid) from public, anon;
grant execute on function public.mark_studio_notification_read(uuid) to authenticated;

comment on table public.studio_notifications is 'Private customer inbox. Scheduled by the trusted retention worker; customers can only read and mark their own items.';
comment on table public.studio_occasion_reminders is 'Customer-entered occasion dates. Occasion notifications are opt-in and can be disabled or deleted by the customer.';
comment on column public.storage_subscriptions.grace_ends_at is 'Grace-period boundary; stored media is not automatically deleted when this timestamp passes.';
