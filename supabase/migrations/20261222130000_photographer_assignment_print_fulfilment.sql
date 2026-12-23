-- Batch 4: photographer assignment and print fulfilment tracking.
alter table public.bookings
  add column if not exists assigned_photographer_id uuid references public.profiles(id) on delete set null,
  add column if not exists photographer_assigned_by uuid references public.profiles(id) on delete set null,
  add column if not exists photographer_assigned_at timestamptz;

create index if not exists studio_bookings_photographer_schedule_idx
  on public.bookings(assigned_photographer_id, starts_at)
  where brand = 'studio' and assigned_photographer_id is not null;

create or replace function public.assign_studio_photographer(
  p_booking_id uuid,
  p_photographer_id uuid
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = actor and sm.brand = 'studio' and sm.role in ('owner','manager')
  ) then raise exception 'Only studio owners and managers can assign photographers'; end if;

  if p_photographer_id is not null and not exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = p_photographer_id and sm.brand = 'studio'
      and sm.role in ('photographer','owner','manager')
  ) then raise exception 'Selected user is not an active studio photographer'; end if;

  update public.bookings
  set assigned_photographer_id = p_photographer_id,
      photographer_assigned_by = actor,
      photographer_assigned_at = case when p_photographer_id is null then null else now() end
  where id = p_booking_id and brand = 'studio'
    and status in ('requested','confirmed');
  if not found then raise exception 'Booking cannot be assigned in its current state'; end if;
  return true;
end;
$$;
revoke all on function public.assign_studio_photographer(uuid,uuid) from public;
grant execute on function public.assign_studio_photographer(uuid,uuid) to authenticated;

alter table public.studio_print_orders
  add column if not exists tracking_reference text,
  add column if not exists fulfillment_note text,
  add column if not exists fulfilled_at timestamptz,
  add column if not exists updated_by uuid references public.profiles(id) on delete set null;

alter table public.studio_print_orders
  drop constraint if exists studio_print_orders_tracking_reference_length;
alter table public.studio_print_orders
  add constraint studio_print_orders_tracking_reference_length
  check (tracking_reference is null or char_length(btrim(tracking_reference)) between 3 and 120);
alter table public.studio_print_orders
  drop constraint if exists studio_print_orders_fulfillment_note_length;
alter table public.studio_print_orders
  add constraint studio_print_orders_fulfillment_note_length
  check (fulfillment_note is null or char_length(fulfillment_note) <= 1200);
