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
  and public.has_studio_staff_role(array['owner','manager']::text[])
)
with check (
  brand = 'studio'
  and public.has_studio_staff_role(array['owner','manager']::text[])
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
using (public.has_studio_staff_role(array['owner','manager']::text[]))
with check (public.has_studio_staff_role(array['owner','manager']::text[]));

drop policy if exists studio_print_order_items_staff_read on public.studio_print_order_items;
create policy studio_print_order_items_staff_read on public.studio_print_order_items
for select to authenticated
using (public.is_studio_finance_staff());

-- All role grants and removals are atomic with their audit entry. Only the current
-- studio owner may call this RPC; the Edge Function is responsible only for Auth invites.
create or replace function public.manage_studio_staff_membership(
  p_action text,
  p_target_user_id uuid,
  p_target_email text,
  p_role text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_target_is_owner boolean;
  v_previous_roles text[];
  v_can_view_photos boolean := false;
begin
  if v_actor is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = v_actor and sm.brand = 'studio' and sm.role::text = 'owner'
  ) then
    raise exception 'STUDIO_OWNER_REQUIRED' using errcode = '42501';
  end if;

  if p_action not in ('invite','change_role','deactivate') then
    raise exception 'INVALID_STAFF_ACTION' using errcode = '22023';
  end if;
  if p_target_user_id is null or nullif(trim(coalesce(p_target_email,'')), '') is null then
    raise exception 'STAFF_TARGET_REQUIRED' using errcode = '22023';
  end if;

  select exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = p_target_user_id and sm.brand = 'studio' and sm.role::text = 'owner'
  ) into v_target_is_owner;

  if v_target_is_owner then
    raise exception 'OWNER_MEMBERSHIP_PROTECTED' using errcode = '42501';
  end if;

  select coalesce(array_agg(sm.role::text order by sm.role::text), '{}'::text[])
  into v_previous_roles
  from public.staff_memberships sm
  where sm.user_id = p_target_user_id and sm.brand = 'studio';

  if p_action = 'deactivate' then
    delete from public.staff_memberships sm
    where sm.user_id = p_target_user_id and sm.brand = 'studio' and sm.role::text <> 'owner';

    if not found then
      raise exception 'STUDIO_STAFF_NOT_FOUND' using errcode = 'P0002';
    end if;

    insert into public.staff_access_audit(actor_user_id,target_user_id,target_email,action,role,details)
    values(v_actor,p_target_user_id,lower(trim(p_target_email)),'deactivated',null,
      jsonb_build_object('previous_roles',to_jsonb(v_previous_roles)));

    return jsonb_build_object('ok',true,'action','deactivated');
  end if;

  if p_role not in ('manager','photographer','editor','support_agent','moderator','finance') then
    raise exception 'INVALID_STUDIO_STAFF_ROLE' using errcode = '22023';
  end if;

  delete from public.staff_memberships sm
  where sm.user_id = p_target_user_id and sm.brand = 'studio' and sm.role::text <> 'owner';

  v_can_view_photos := p_role in ('photographer','editor');
  insert into public.staff_memberships(user_id,brand,role,can_view_studio_photos)
  values(p_target_user_id,'studio',p_role::public.staff_role,v_can_view_photos);

  insert into public.staff_access_audit(actor_user_id,target_user_id,target_email,action,role,details)
  values(v_actor,p_target_user_id,lower(trim(p_target_email)),
    case when p_action = 'invite' then 'invited' else 'role_changed' end,
    p_role,jsonb_build_object('previous_roles',to_jsonb(v_previous_roles)));

  return jsonb_build_object('ok',true,'action',p_action,'role',p_role);
end;
$function$;

revoke all on function public.manage_studio_staff_membership(text,uuid,text,text) from public, anon;
grant execute on function public.manage_studio_staff_membership(text,uuid,text,text) to authenticated;

-- Preserve each employee's ability to verify their own studio membership.
drop policy if exists memberships_read_self on public.staff_memberships;
create policy memberships_read_self on public.staff_memberships
for select to authenticated
using (user_id = auth.uid());

-- Owner and super-admin/manager can view studio memberships to make assignments.
-- Ordinary staff retain the self-only membership policy.
drop policy if exists staff_memberships_manager_read on public.staff_memberships;
create policy staff_memberships_manager_read on public.staff_memberships
for select to authenticated
using (
  brand = 'studio'
  and public.has_studio_staff_role(array['owner','manager']::text[])
);

-- Table privileges are separate from RLS. Grant only the operations the
-- existing row policies are designed to constrain.
grant select on public.staff_memberships to authenticated;

grant select on public.payments to authenticated;

grant update on public.studio_print_orders to authenticated;

grant select, insert, update, delete on public.feed_posts to authenticated;
grant select, insert, update, delete on public.feed_media to authenticated;
grant select, insert, update on public.feed_submissions to authenticated;
grant select, insert, update on public.feed_reports to authenticated;
