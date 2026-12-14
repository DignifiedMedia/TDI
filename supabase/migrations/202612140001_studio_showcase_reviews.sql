-- Public-facing Dignified Media showcase and moderated customer reviews.
-- Additive migration only. Apply to the selected Supabase project after review.
-- Private delivery galleries remain in galleries/photos and are never exposed here.

create table if not exists public.studio_showcase_items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 2 and 140),
  caption text,
  category text not null default 'featured'
    check (category in ('featured','portraits','weddings','events','fashion','commercial','campaigns')),
  storage_path text not null,
  preview_path text,
  alt_text text not null check (length(btrim(alt_text)) between 3 and 240),
  is_featured boolean not null default false,
  is_published boolean not null default false,
  position integer not null default 0 check (position >= 0),
  published_at timestamptz,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists studio_showcase_published_idx
  on public.studio_showcase_items(is_featured desc, position, published_at desc)
  where is_published = true;

create table if not exists public.studio_customer_reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  review_text text check (review_text is null or length(review_text) <= 2000),
  public_label text,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  submitted_at timestamptz not null default now(),
  moderated_by uuid references public.profiles(id),
  moderated_at timestamptz,
  created_at timestamptz not null default now(),
  check (review_text is not null or rating is not null)
);

create index if not exists studio_reviews_approved_idx
  on public.studio_customer_reviews(submitted_at desc)
  where status = 'approved';

alter table public.studio_showcase_items enable row level security;
alter table public.studio_customer_reviews enable row level security;

-- Public can see only admin-published showcase metadata.
create policy studio_showcase_public_read
  on public.studio_showcase_items for select to anon, authenticated
  using (is_published = true);

-- Studio owners/managers manage showcase records. Storage access remains separately controlled.
create policy studio_showcase_staff_manage
  on public.studio_showcase_items for all to authenticated
  using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager')
  ))
  with check (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager')
  ));

-- Public can read only approved review content.
create policy studio_reviews_public_read
  on public.studio_customer_reviews for select to anon, authenticated
  using (status = 'approved');

-- Moderators can inspect pending and rejected reviews in the staff console.
create policy studio_reviews_staff_read
  on public.studio_customer_reviews for select to authenticated
  using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager')
  ));

-- A customer may submit a review only for their own completed/ready studio booking.
create policy studio_reviews_customer_submit
  on public.studio_customer_reviews for insert to authenticated
  with check (
    client_id = auth.uid()
    and exists (
      select 1 from public.bookings b
      where b.id = booking_id
        and b.client_id = auth.uid()
        and b.brand = 'studio'
        and b.status = 'ready'
    )
  );

-- Studio owners/managers moderate reviews; customers cannot approve their own submissions.
create policy studio_reviews_staff_moderate
  on public.studio_customer_reviews for update to authenticated
  using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager')
  ))
  with check (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager')
  ));

comment on table public.studio_showcase_items is
  'Admin-curated public portfolio. Never store private client delivery photos here without explicit portfolio consent.';
comment on table public.studio_customer_reviews is
  'Moderated reviews tied to a completed studio booking. Only approved reviews are publicly readable.';
