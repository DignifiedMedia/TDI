-- Stage 1: Dignified Media studio staff access.
-- This migration is source-controlled only. Validate in a non-production environment
-- before applying it to the live Dignified Media Supabase project.

alter type public.staff_role add value if not exists 'moderator';
alter type public.staff_role add value if not exists 'finance';

create table if not exists public.staff_access_audit (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  target_email text not null,
  action text not null check (action in ('invited', 'role_changed', 'deactivated')),
  role text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists staff_access_audit_created_at_idx
  on public.staff_access_audit(created_at desc);
create index if not exists staff_access_audit_target_user_idx
  on public.staff_access_audit(target_user_id, created_at desc);

alter table public.staff_access_audit enable row level security;
revoke all on table public.staff_access_audit from public, anon, authenticated;
grant select, insert on table public.staff_access_audit to service_role;

-- All app-facing permission checks use server-owned staff_memberships rows.
-- Never derive a staff role from user-editable profile metadata.
create or replace function public.has_studio_staff_role(p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null and exists (
    select 1
    from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role::text = any(coalesce(p_roles, '{}'::text[]))
  );
$function$;

create or replace function public.is_studio_operations_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.has_studio_staff_role(array['owner','manager','support_agent']::text[]);
$function$;

create or replace function public.is_studio_feed_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.has_studio_staff_role(array['owner','manager','moderator']::text[]);
$function$;

create or replace function public.is_studio_gallery_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.has_studio_staff_role(array['owner','manager','editor']::text[]);
$function$;

create or replace function public.is_studio_finance_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.has_studio_staff_role(array['owner','manager','finance']::text[]);
$function$;

revoke all on function public.has_studio_staff_role(text[]) from public, anon;
revoke all on function public.is_studio_operations_staff() from public, anon;
revoke all on function public.is_studio_feed_moderator() from public, anon;
revoke all on function public.is_studio_gallery_staff() from public, anon;
revoke all on function public.is_studio_finance_staff() from public, anon;
grant execute on function public.has_studio_staff_role(text[]) to authenticated;
grant execute on function public.is_studio_operations_staff() to authenticated;
grant execute on function public.is_studio_feed_moderator() to authenticated;
grant execute on function public.is_studio_gallery_staff() to authenticated;
grant execute on function public.is_studio_finance_staff() to authenticated;

-- Booking visibility: managers/support can work the queue; photographers see only
-- bookings assigned to their own account. Editors and finance do not get this access.
drop policy if exists bookings_staff_read on public.bookings;
create policy bookings_staff_read on public.bookings
for select to authenticated
using (
  brand = 'studio' and (
    public.has_studio_staff_role(array['owner','manager','support_agent']::text[])
    or (
      public.has_studio_staff_role(array['photographer']::text[])
      and (assigned_photographer_id = auth.uid() or assigned_photographer = auth.uid())
    )
  )
);

drop policy if exists bookings_staff_update on public.bookings;
create policy bookings_staff_update on public.bookings
for update to authenticated
using (
  brand = 'studio'
  and public.has_studio_staff_role(array['owner','manager','support_agent']::text[])
)
with check (
  brand = 'studio'
  and public.has_studio_staff_role(array['owner','manager','support_agent']::text[])
);

-- Customer messaging is restricted to owner, manager and support agents.
drop policy if exists conversations_staff_read on public.conversations;
create policy conversations_staff_read on public.conversations
for select to authenticated
using (
  brand = 'studio'
  and public.has_studio_staff_role(array['owner','manager','support_agent']::text[])
);

drop policy if exists conversations_staff_update on public.conversations;
create policy conversations_staff_update on public.conversations
for update to authenticated
using (
  brand = 'studio'
  and public.has_studio_staff_role(array['owner','manager','support_agent']::text[])
)
with check (
  brand = 'studio'
  and public.has_studio_staff_role(array['owner','manager','support_agent']::text[])
);

drop policy if exists messages_staff_read on public.messages;
create policy messages_staff_read on public.messages
for select to authenticated
using (
  exists (
    select 1 from public.conversations c
    where c.id = messages.conversation_id
      and c.brand = 'studio'
      and public.has_studio_staff_role(array['owner','manager','support_agent']::text[])
  )
);

drop policy if exists messages_staff_create on public.messages;
create policy messages_staff_create on public.messages
for insert to authenticated
with check (
  sender_id = auth.uid()
  and sender_kind = 'staff'
  and ai_reply_to is null
  and assistant_model is null
  and exists (
    select 1 from public.conversations c
    where c.id = messages.conversation_id
      and c.brand = 'studio'
      and public.has_studio_staff_role(array['owner','manager','support_agent']::text[])
  )
);

-- Editors can handle correction requests; they do not gain access to customer chats.
drop policy if exists gallery_correction_requests_staff_read on public.gallery_correction_requests;
create policy gallery_correction_requests_staff_read on public.gallery_correction_requests
for select to authenticated
using (public.is_studio_gallery_staff());

drop policy if exists gallery_correction_requests_staff_update on public.gallery_correction_requests;
create policy gallery_correction_requests_staff_update on public.gallery_correction_requests
for update to authenticated
using (public.is_studio_gallery_staff())
with check (public.is_studio_gallery_staff());

-- Finance staff can review payments and print-order fulfilment, but cannot mark a
-- payment successful: payment verification remains server/provider controlled.
drop policy if exists payments_staff_read on public.payments;
create policy payments_staff_read on public.payments
for select to authenticated
using (
  brand = 'studio'
  and public.is_studio_finance_staff()
);

drop policy if exists studio_print_orders_staff_read on public.studio_print_orders;
create policy studio_print_orders_staff_read on public.studio_print_orders
for select to authenticated
using (public.is_studio_finance_staff());

drop policy if exists studio_print_orders_staff_update on public.studio_print_orders;
create policy studio_print_orders_staff_update on public.studio_print_orders
for update to authenticated
using (public.is_studio_finance_staff())
with check (public.is_studio_finance_staff());
