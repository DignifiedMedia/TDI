-- Atomically approve a studio reschedule and move its booking.
-- Commit to the test branch only; do not apply to Supabase without owner approval.
create or replace function public.approve_studio_reschedule(
  p_request_id uuid,
  p_staff_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.studio_reschedule_requests%rowtype;
  v_booking public.bookings%rowtype;
begin
  if not exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager','photographer')
  ) then
    raise exception 'Not authorized to approve studio reschedules' using errcode = '42501';
  end if;

  select * into v_request
  from public.studio_reschedule_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Reschedule request not found' using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'Only pending reschedule requests can be approved' using errcode = '55000';
  end if;
  if v_request.requested_starts_at <= now() then
    raise exception 'Requested session time must be in the future' using errcode = '22023';
  end if;

  select * into v_booking
  from public.bookings
  where id = v_request.booking_id
    and client_id = v_request.client_id
    and brand = 'studio'
  for update;

  if not found then
    raise exception 'The linked studio booking could not be found' using errcode = 'P0002';
  end if;
  if v_booking.status not in ('requested','confirmed') then
    raise exception 'This booking can no longer be rescheduled' using errcode = '55000';
  end if;

  -- The booking exclusion constraint checks photographer overlap during this update.
  -- Any conflict aborts the transaction, leaving both booking and request unchanged.
  update public.bookings
     set starts_at = v_request.requested_starts_at,
         ends_at = v_request.requested_ends_at
   where id = v_booking.id;

  update public.studio_reschedule_requests
     set status = 'approved',
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         staff_note = nullif(trim(coalesce(p_staff_note,'')), '')
   where id = v_request.id;
end;
$$;

revoke all on function public.approve_studio_reschedule(uuid,text) from public;
grant execute on function public.approve_studio_reschedule(uuid,text) to authenticated;
