-- Batch 4: private QR event upload galleries and guest-photo moderation.
-- Guest uploads are isolated from delivered customer galleries and public feeds.
create table if not exists public.studio_event_galleries (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  upload_closes_at timestamptz not null,
  uploads_enabled boolean not null default true,
  max_uploads integer not null default 200 check (max_uploads between 1 and 1000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.studio_event_upload_intents (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.studio_event_galleries(id) on delete cascade,
  object_path text not null unique,
  guest_name text not null check (char_length(btrim(guest_name)) between 2 and 80),
  content_type text not null check (content_type in ('image/jpeg','image/png','image/webp','image/heic','image/heif')),
  expected_size_bytes bigint not null check (expected_size_bytes between 1 and 15728640),
  consent_at timestamptz not null,
  status text not null default 'issued' check (status in ('issued','completed','expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.studio_event_guest_uploads (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.studio_event_galleries(id) on delete cascade,
  intent_id uuid not null unique references public.studio_event_upload_intents(id) on delete restrict,
  guest_name text not null,
  object_path text not null unique,
  content_type text not null,
  file_size_bytes bigint not null check (file_size_bytes between 1 and 15728640),
  consent_at timestamptz not null,
  status text not null default 'pending_review'
    check (status in ('pending_review','approved_for_editing','rejected')),
  staff_note text,
  moderated_by uuid references public.profiles(id),
  moderated_at timestamptz,
  created_at timestamptz not null default now(),
  check (staff_note is null or char_length(staff_note) <= 1200)
);

create index if not exists studio_event_galleries_created_idx
  on public.studio_event_galleries(created_at desc);
create index if not exists studio_event_upload_intents_capacity_idx
  on public.studio_event_upload_intents(event_id,status,expires_at);
create index if not exists studio_event_guest_uploads_queue_idx
  on public.studio_event_guest_uploads(status,created_at);

alter table public.studio_event_galleries enable row level security;
alter table public.studio_event_upload_intents enable row level security;
alter table public.studio_event_guest_uploads enable row level security;

create policy studio_event_galleries_staff_read on public.studio_event_galleries
  for select to authenticated using (
    exists (
      select 1 from public.staff_memberships sm
      where sm.user_id = auth.uid() and sm.brand = 'studio'
        and sm.role in ('owner','manager','photographer','editor','support_agent')
    )
  );

create policy studio_event_galleries_manager_insert on public.studio_event_galleries
  for insert to authenticated with check (
    created_by = auth.uid()
    and exists (
      select 1 from public.staff_memberships sm
      where sm.user_id = auth.uid() and sm.brand = 'studio'
        and sm.role in ('owner','manager')
    )
    and exists (
      select 1 from public.bookings b
      where b.id = booking_id and b.brand = 'studio'
        and b.status::text in ('confirmed','shot','editing','ready')
    )
  );

create policy studio_event_galleries_manager_update on public.studio_event_galleries
  for update to authenticated using (
    exists (
      select 1 from public.staff_memberships sm
      where sm.user_id = auth.uid() and sm.brand = 'studio'
        and sm.role in ('owner','manager')
    )
  ) with check (
    exists (
      select 1 from public.staff_memberships sm
      where sm.user_id = auth.uid() and sm.brand = 'studio'
        and sm.role in ('owner','manager')
    )
  );

grant select, insert, update on public.studio_event_galleries to authenticated;

-- Upload intents and guest submissions are written only by the server-side function.
revoke all on public.studio_event_upload_intents from anon, authenticated;
grant all on public.studio_event_upload_intents to service_role;
revoke insert, update, delete on public.studio_event_guest_uploads from anon, authenticated;
grant select on public.studio_event_guest_uploads to authenticated;
grant all on public.studio_event_guest_uploads to service_role;

create policy studio_event_guest_uploads_staff_read on public.studio_event_guest_uploads
  for select to authenticated using (
    exists (
      select 1 from public.staff_memberships sm
      where sm.user_id = auth.uid() and sm.brand = 'studio'
        and sm.role in ('owner','manager','photographer','editor','support_agent')
    )
  );

-- Private bucket: signed upload URLs are issued only after the event token and quota are checked.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values (
  'studio-event-uploads',
  'studio-event-uploads',
  false,
  15728640,
  array['image/jpeg','image/png','image/webp','image/heic','image/heif']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Reserve quota atomically so simultaneous guests cannot overrun an event's upload limit.
create or replace function public.reserve_studio_event_upload_intent(
  p_event_id uuid,
  p_object_path text,
  p_guest_name text,
  p_content_type text,
  p_expected_size_bytes bigint,
  p_consent_at timestamptz
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  event_row public.studio_event_galleries%rowtype;
  completed_count integer;
  reserved_count integer;
  intent_id uuid;
begin
  if p_expected_size_bytes is null or p_expected_size_bytes < 1 or p_expected_size_bytes > 15728640 then
    raise exception 'Image size must be between 1 byte and 15 MB';
  end if;
  if p_content_type not in ('image/jpeg','image/png','image/webp','image/heic','image/heif') then
    raise exception 'Unsupported image format';
  end if;
  if p_guest_name is null or char_length(btrim(p_guest_name)) not between 2 and 80 then
    raise exception 'Enter a name between 2 and 80 characters';
  end if;
  if p_consent_at is null then raise exception 'Guest upload consent is required'; end if;
  if p_object_path !~ ('^' || p_event_id::text || '/[0-9a-f-]{36}[.](jpg|png|webp|heic|heif)$') then
    raise exception 'Invalid upload path';
  end if;

  select * into event_row
  from public.studio_event_galleries
  where id = p_event_id
  for update;

  if not found or not event_row.uploads_enabled or event_row.upload_closes_at <= now() then
    raise exception 'This event is not accepting uploads';
  end if;

  select count(*)::integer into completed_count
  from public.studio_event_guest_uploads
  where event_id = p_event_id;

  select count(*)::integer into reserved_count
  from public.studio_event_upload_intents
  where event_id = p_event_id and status = 'issued' and expires_at > now();

  if completed_count + reserved_count >= event_row.max_uploads then
    raise exception 'This event has reached its guest upload limit';
  end if;

  insert into public.studio_event_upload_intents(
    event_id,object_path,guest_name,content_type,expected_size_bytes,consent_at,expires_at
  ) values (
    p_event_id,p_object_path,btrim(p_guest_name),p_content_type,p_expected_size_bytes,p_consent_at,now() + interval '2 hours'
  ) returning id into intent_id;

  return intent_id;
end;
$$;
revoke all on function public.reserve_studio_event_upload_intent(uuid,text,text,text,bigint,timestamptz) from public, anon, authenticated;
grant execute on function public.reserve_studio_event_upload_intent(uuid,text,text,text,bigint,timestamptz) to service_role;

comment on table public.studio_event_galleries is
  'Private, token-protected event upload pages associated with Dignified Media bookings.';
comment on table public.studio_event_upload_intents is
  'Short-lived server-created upload reservations; inaccessible from public client APIs.';
comment on table public.studio_event_guest_uploads is
  'Private guest image submissions awaiting studio moderation; never automatically published or added to delivered galleries.';
