-- Dignified Media customer experience: booking-linked support, media attachments,
-- internal staff notes, photo selections, revisions, rescheduling and notifications.
-- This migration is committed to the test branch only; do not apply to production
-- until reviewed and explicitly approved.

-- Fix the message trigger from the support-chat migration: the trigger must update
-- the parent conversation even when the sender is a customer with no UPDATE grant.
create or replace function public.touch_studio_conversation_from_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations
     set last_message_at = new.created_at,
         updated_at = now(),
         status = case
           when exists (
             select 1 from public.staff_memberships sm
             where sm.user_id = new.sender_id
               and sm.brand = 'studio'
               and sm.role in ('owner','manager','support_agent','photographer','editor')
           ) then 'waiting_customer'
           else 'waiting_staff'
         end
   where id = new.conversation_id
     and brand = 'studio';
  return new;
end;
$$;

alter table public.messages
  add column if not exists message_kind text not null default 'text'
    check (message_kind in ('text','image','file','voice')),
  add column if not exists attachment_mime_type text,
  add column if not exists attachment_size_bytes bigint
    check (attachment_size_bytes is null or attachment_size_bytes between 0 and 15728640),
  add column if not exists duration_seconds integer
    check (duration_seconds is null or duration_seconds between 1 and 600);

-- Booking-linked chat is constrained to the conversation's own customer and studio brand.
create or replace function public.validate_studio_conversation_booking()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.brand = 'studio' and new.booking_id is not null and not exists (
    select 1 from public.bookings b
    where b.id = new.booking_id and b.client_id = new.client_id and b.brand = 'studio'
  ) then
    raise exception 'Booking must belong to this customer and studio brand';
  end if;
  return new;
end;
$$;

drop trigger if exists studio_conversation_booking_guard on public.conversations;
create trigger studio_conversation_booking_guard
before insert or update of booking_id, client_id, brand on public.conversations
for each row execute function public.validate_studio_conversation_booking();

-- Private notes are a separate table: they can never leak into customer message queries.
create table if not exists public.conversation_internal_notes (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  note text not null check (length(trim(note)) between 1 and 5000),
  created_at timestamptz not null default now()
);
alter table public.conversation_internal_notes enable row level security;
create index if not exists conversation_internal_notes_thread_idx
  on public.conversation_internal_notes(conversation_id,created_at desc);
create policy studio_staff_internal_notes_read on public.conversation_internal_notes
for select to authenticated using (
  exists(select 1 from public.conversations c join public.staff_memberships sm
    on sm.user_id=auth.uid() and sm.brand='studio'
    where c.id=conversation_id and c.brand='studio'
      and sm.role in ('owner','manager','support_agent','photographer','editor')
      and (sm.role in ('owner','manager','support_agent') or c.assigned_staff=auth.uid()))
);
create policy studio_staff_internal_notes_insert on public.conversation_internal_notes
for insert to authenticated with check (
  author_id=auth.uid() and exists(select 1 from public.conversations c join public.staff_memberships sm
    on sm.user_id=auth.uid() and sm.brand='studio'
    where c.id=conversation_id and c.brand='studio'
      and sm.role in ('owner','manager','support_agent','photographer','editor')
      and (sm.role in ('owner','manager','support_agent') or c.assigned_staff=auth.uid()))
);

-- Reusable, staff-managed responses for common customer questions.
create table if not exists public.studio_message_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null check(length(trim(title)) between 1 and 100),
  body text not null check(length(trim(body)) between 1 and 3000),
  category text not null default 'general',
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.studio_message_templates enable row level security;
create policy studio_templates_staff_read on public.studio_message_templates
for select to authenticated using (exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio'
    and sm.role in ('owner','manager','support_agent')));
create policy studio_templates_managers_write on public.studio_message_templates
for all to authenticated using (exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio' and sm.role in ('owner','manager')))
with check (created_by=auth.uid() and exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio' and sm.role in ('owner','manager')));

-- Customer requests a new session time; staff must confirm it before the booking changes.
create table if not exists public.studio_reschedule_requests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  client_id uuid not null references public.profiles(id),
  requested_starts_at timestamptz not null,
  requested_ends_at timestamptz not null,
  customer_note text,
  status text not null default 'pending'
    check(status in ('pending','approved','declined','withdrawn')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  staff_note text,
  created_at timestamptz not null default now(),
  check(requested_ends_at>requested_starts_at)
);
alter table public.studio_reschedule_requests enable row level security;
create index if not exists studio_reschedule_booking_idx on public.studio_reschedule_requests(booking_id,created_at desc);
create policy studio_reschedule_customer_read on public.studio_reschedule_requests
for select to authenticated using(client_id=auth.uid());
create policy studio_reschedule_customer_create on public.studio_reschedule_requests
for insert to authenticated with check(client_id=auth.uid() and exists(
  select 1 from public.bookings b where b.id=booking_id and b.client_id=auth.uid()
    and b.brand='studio' and b.status in ('requested','confirmed')
));
create policy studio_reschedule_staff_read on public.studio_reschedule_requests
for select to authenticated using(exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio'
    and sm.role in ('owner','manager','support_agent')));
create policy studio_reschedule_staff_update on public.studio_reschedule_requests
for update to authenticated using(exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio' and sm.role in ('owner','manager','support_agent')))
with check(exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio' and sm.role in ('owner','manager','support_agent')));

-- Favourite selections belong to a private delivered gallery and its customer.
create table if not exists public.studio_photo_selections (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.photos(id) on delete cascade,
  gallery_id uuid not null references public.galleries(id) on delete cascade,
  client_id uuid not null references public.profiles(id),
  is_favourite boolean not null default true,
  note text check(note is null or length(note)<=1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(photo_id,client_id)
);
alter table public.studio_photo_selections enable row level security;
create policy studio_photo_selection_customer_all on public.studio_photo_selections
for all to authenticated using(client_id=auth.uid() and exists(
  select 1 from public.galleries g where g.id=gallery_id and g.client_id=auth.uid()))
with check(client_id=auth.uid() and exists(
  select 1 from public.galleries g join public.photos p on p.gallery_id=g.id
  where g.id=gallery_id and g.client_id=auth.uid() and p.id=photo_id));
create policy studio_photo_selection_staff_read on public.studio_photo_selections
for select to authenticated using(exists(select 1 from public.staff_memberships sm
  join public.galleries g on g.id=gallery_id
  where sm.user_id=auth.uid() and sm.brand='studio'
    and sm.role in ('owner','manager','photographer','editor')
    and (sm.role in ('owner','manager') or exists(select 1 from public.bookings b
      where b.id=g.booking_id and b.assigned_photographer=auth.uid()))));

-- Revision/correction requests have a controlled allowance per gallery.
create table if not exists public.studio_revision_requests (
  id uuid primary key default gen_random_uuid(),
  gallery_id uuid not null references public.galleries(id) on delete cascade,
  client_id uuid not null references public.profiles(id),
  request_text text not null check(length(trim(request_text)) between 1 and 3000),
  status text not null default 'submitted'
    check(status in ('submitted','accepted','in_progress','completed','declined')),
  revision_round integer not null default 1 check(revision_round between 1 and 3),
  staff_response text,
  reviewed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.studio_revision_requests enable row level security;
create index if not exists studio_revision_gallery_idx on public.studio_revision_requests(gallery_id,created_at desc);
create policy studio_revision_customer_read on public.studio_revision_requests
for select to authenticated using(client_id=auth.uid());
create policy studio_revision_customer_create on public.studio_revision_requests
for insert to authenticated with check(client_id=auth.uid() and exists(
  select 1 from public.galleries g where g.id=gallery_id and g.client_id=auth.uid()
    and g.delivered_at is not null
) and revision_round <= 2);
create policy studio_revision_staff_read on public.studio_revision_requests
for select to authenticated using(exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio'
    and sm.role in ('owner','manager','editor','support_agent')));
create policy studio_revision_staff_update on public.studio_revision_requests
for update to authenticated using(exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio'
    and sm.role in ('owner','manager','editor','support_agent')))
with check(exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio'
    and sm.role in ('owner','manager','editor','support_agent')));

-- In-app notification queue for booking, payment, chat and gallery events.
create table if not exists public.studio_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check(length(trim(title)) between 1 and 120),
  body text not null check(length(trim(body)) between 1 and 1000),
  kind text not null check(kind in ('booking','payment','chat','gallery','reminder','review','system')),
  related_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.studio_notifications enable row level security;
create index if not exists studio_notifications_user_idx on public.studio_notifications(user_id,created_at desc);
create policy studio_notifications_customer_read on public.studio_notifications
for select to authenticated using(user_id=auth.uid());
create policy studio_notifications_customer_mark_read on public.studio_notifications
for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

-- Shoot-day preparation checklist; customer can complete their own items, staff can manage.
create table if not exists public.studio_shoot_checklists (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  client_id uuid not null references public.profiles(id),
  title text not null check(length(trim(title)) between 1 and 180),
  is_completed boolean not null default false,
  completed_at timestamptz,
  position integer not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
alter table public.studio_shoot_checklists enable row level security;
create policy studio_checklist_customer_read on public.studio_shoot_checklists
for select to authenticated using(client_id=auth.uid());
create policy studio_checklist_customer_complete on public.studio_shoot_checklists
for update to authenticated using(client_id=auth.uid()) with check(client_id=auth.uid());
create policy studio_checklist_staff_manage on public.studio_shoot_checklists
for all to authenticated using(exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio' and sm.role in ('owner','manager','support_agent')))
with check(exists(select 1 from public.staff_memberships sm
  where sm.user_id=auth.uid() and sm.brand='studio' and sm.role in ('owner','manager','support_agent')));

-- Separate private bucket for chat media; never expose customer chat attachments publicly.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('studio-chat-attachments','studio-chat-attachments',false,15728640,
  array['image/jpeg','image/png','image/webp','application/pdf','audio/mp4','audio/mpeg','audio/webm','audio/ogg'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy studio_chat_attachment_upload on storage.objects
for insert to authenticated with check(
  bucket_id='studio-chat-attachments'
  and exists (
    select 1 from public.conversations c
    where c.id::text = (storage.foldername(name))[1]
      and c.brand='studio'
      and (c.client_id=auth.uid() or exists (
        select 1 from public.staff_memberships sm
        where sm.user_id=auth.uid() and sm.brand='studio'
          and (sm.role in ('owner','manager','support_agent')
            or (sm.role in ('photographer','editor') and c.assigned_staff=auth.uid()))
      ))
  )
);
create policy studio_chat_attachment_read on storage.objects
for select to authenticated using(
  bucket_id='studio-chat-attachments'
  and exists (
    select 1 from public.conversations c
    where c.id::text = (storage.foldername(name))[1]
      and c.brand='studio'
      and (c.client_id=auth.uid() or exists (
        select 1 from public.staff_memberships sm
        where sm.user_id=auth.uid() and sm.brand='studio'
          and (sm.role in ('owner','manager','support_agent')
            or (sm.role in ('photographer','editor') and c.assigned_staff=auth.uid()))
      ))
  )
);
create policy studio_chat_attachment_delete on storage.objects
for delete to authenticated using(
  bucket_id='studio-chat-attachments'
  and owner_id=auth.uid()::text
  and exists (
    select 1 from public.conversations c
    where c.id::text = (storage.foldername(name))[1]
      and c.brand='studio'
      and (c.client_id=auth.uid() or exists (
        select 1 from public.staff_memberships sm
        where sm.user_id=auth.uid() and sm.brand='studio'
          and (sm.role in ('owner','manager','support_agent')
            or (sm.role in ('photographer','editor') and c.assigned_staff=auth.uid()))
      ))
  )
);

-- Realtime is needed by both customer and staff chat screens.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;
end $$;
