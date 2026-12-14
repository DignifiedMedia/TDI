-- Push delivery and operational reporting foundation. Delivery is performed by
-- a trusted server/worker; client apps never receive push-provider credentials.

alter table public.profiles
  add column if not exists push_token text,
  add column if not exists push_platform text
    check(push_platform is null or push_platform in ('ios','android','web')),
  add column if not exists push_token_updated_at timestamptz;

create table if not exists public.studio_reminder_jobs (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  reminder_kind text not null check(reminder_kind in ('booking_confirmed','shoot_24h','shoot_2h','payment_due','gallery_ready')),
  scheduled_for timestamptz not null,
  status text not null default 'pending' check(status in ('pending','processing','sent','failed','cancelled')),
  attempts integer not null default 0 check(attempts between 0 and 10),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique(booking_id,reminder_kind)
);
alter table public.studio_reminder_jobs enable row level security;
create index if not exists studio_reminder_due_idx
  on public.studio_reminder_jobs(scheduled_for) where status='pending';

-- Customers may see their own reminder status, but only a trusted server may enqueue or deliver.
create policy studio_reminders_customer_read on public.studio_reminder_jobs
for select to authenticated using(recipient_id=auth.uid());

create table if not exists public.studio_staff_activity (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.profiles(id),
  event_kind text not null check(event_kind in ('reply_sent','conversation_assigned','booking_updated','gallery_delivered','revision_handled')),
  conversation_id uuid references public.conversations(id) on delete set null,
  booking_id uuid references public.bookings(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.studio_staff_activity enable row level security;
create index if not exists studio_staff_activity_staff_idx
  on public.studio_staff_activity(staff_id,created_at desc);
create policy studio_activity_staff_read on public.studio_staff_activity
for select to authenticated using(exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio' and sm.role in ('owner','manager')));
-- Activity is written by trusted server functions only; no client insert policy.

-- Push tokens are private to their owner. A trusted server reads them for delivery.
create policy profiles_push_token_owner_read on public.profiles
for select to authenticated using(id=auth.uid());
