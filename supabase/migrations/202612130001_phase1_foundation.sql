-- Phase 1 database foundation. TEST project only; production deployment requires explicit approval.
create extension if not exists pgcrypto;
create extension if not exists btree_gist;

create type public.business_brand as enum ('studio','institute');
create type public.booking_status as enum ('requested','confirmed','shot','editing','ready','cancelled');
create type public.payment_status as enum ('pending','success','failed','refunded');
create type public.staff_role as enum ('owner','manager','photographer','editor','support_agent','institute_staff');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  phone text,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.staff_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  brand public.business_brand not null,
  role public.staff_role not null,
  can_view_studio_photos boolean not null default false,
  created_at timestamptz not null default now(),
  unique(user_id,brand,role)
);

create table public.session_categories (
  id uuid primary key default gen_random_uuid(),
  brand public.business_brand not null default 'studio',
  name text not null,
  description text,
  price_kobo bigint not null check(price_kobo>=0),
  deposit_kobo bigint not null default 0 check(deposit_kobo>=0 and deposit_kobo<=price_kobo),
  duration_minutes integer not null check(duration_minutes>0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id),
  brand public.business_brand not null default 'studio',
  category_id uuid references public.session_categories(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  assigned_photographer uuid references public.profiles(id),
  status public.booking_status not null default 'requested',
  total_kobo bigint not null check(total_kobo>=0),
  deposit_due_kobo bigint not null default 0 check(deposit_due_kobo>=0),
  notes text,
  created_at timestamptz not null default now(),
  check(ends_at>starts_at)
);

alter table public.bookings add constraint no_photographer_double_booking
exclude using gist(assigned_photographer with =,tstzrange(starts_at,ends_at,'[)') with &&)
where(assigned_photographer is not null and status in ('confirmed','shot','editing'));

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id),
  payer_id uuid not null references public.profiles(id),
  brand public.business_brand not null,
  amount_kobo bigint not null check(amount_kobo>0),
  currency text not null default 'NGN' check(currency='NGN'),
  status public.payment_status not null default 'pending',
  provider text not null default 'paystack',
  provider_reference text unique,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.galleries (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  client_id uuid not null references public.profiles(id),
  title text not null,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  gallery_id uuid not null references public.galleries(id) on delete cascade,
  storage_path text not null,
  preview_path text,
  created_at timestamptz not null default now()
);

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  gallery_id uuid not null references public.galleries(id) on delete cascade,
  token_hash text not null unique,
  password_hash text,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id),
  brand public.business_brand not null default 'studio',
  assigned_staff uuid references public.profiles(id),
  human_handoff boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid references public.profiles(id),
  body text,
  attachment_path text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check(body is not null or attachment_path is not null)
);

create index bookings_client_time_idx on public.bookings(client_id,starts_at desc);
create index payments_booking_idx on public.payments(booking_id,created_at desc);
create index galleries_client_idx on public.galleries(client_id,delivered_at desc);
create index messages_conversation_idx on public.messages(conversation_id,created_at);

-- Enable RLS on every app table. No public photo/share access is granted here.
alter table public.profiles enable row level security;
alter table public.staff_memberships enable row level security;
alter table public.session_categories enable row level security;
alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.galleries enable row level security;
alter table public.photos enable row level security;
alter table public.share_links enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

create policy profiles_read_self on public.profiles for select to authenticated using(id=auth.uid());
create policy profiles_update_self on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy memberships_read_self on public.staff_memberships for select to authenticated using(user_id=auth.uid());
create policy categories_read_active on public.session_categories for select to authenticated using(is_active);
create policy bookings_read_own on public.bookings for select to authenticated using(client_id=auth.uid());
create policy bookings_create_own on public.bookings for insert to authenticated with check(client_id=auth.uid());
create policy payments_read_own on public.payments for select to authenticated using(payer_id=auth.uid());
create policy galleries_read_own on public.galleries for select to authenticated using(client_id=auth.uid());
create policy photos_read_own_gallery on public.photos for select to authenticated using(
  exists(select 1 from public.galleries g where g.id=gallery_id and g.client_id=auth.uid())
);
create policy conversations_read_own on public.conversations for select to authenticated using(client_id=auth.uid());
create policy conversations_create_own on public.conversations for insert to authenticated with check(client_id=auth.uid());
create policy messages_read_own_conversation on public.messages for select to authenticated using(
  exists(select 1 from public.conversations c where c.id=conversation_id and c.client_id=auth.uid())
);
create policy messages_create_own_conversation on public.messages for insert to authenticated with check(
  sender_id=auth.uid() and exists(select 1 from public.conversations c where c.id=conversation_id and c.client_id=auth.uid())
);

-- Admin writes, Paystack verification, public share access and staff cross-brand access
-- must be added via reviewed server-side functions and explicit staff policies.
