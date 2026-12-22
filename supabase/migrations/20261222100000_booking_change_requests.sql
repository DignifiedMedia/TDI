-- Batch 2: controlled booking cancellation and rescheduling requests.
-- Customer requests never directly mutate booking dates/status. Staff approval is required.
create table if not exists public.booking_change_requests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  request_type text not null check (request_type in ('cancellation','reschedule')),
  proposed_starts_at timestamptz,
  customer_note text,
  staff_note text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((request_type='cancellation' and proposed_starts_at is null) or
         (request_type='reschedule' and proposed_starts_at is not null))
);
create unique index if not exists booking_change_one_pending_per_booking
  on public.booking_change_requests(booking_id) where status='pending';
create index if not exists booking_change_queue_idx
  on public.booking_change_requests(status,created_at asc);
create index if not exists booking_change_client_idx
  on public.booking_change_requests(client_id,created_at desc);

alter table public.booking_change_requests enable row level security;
create policy booking_change_client_read on public.booking_change_requests
  for select to authenticated using (client_id=auth.uid());
create policy booking_change_staff_read on public.booking_change_requests
  for select to authenticated using (
    exists(select 1 from public.staff_memberships sm where sm.user_id=auth.uid()
      and sm.brand='studio' and sm.role in ('owner','manager','photographer','editor','support_agent'))
  );
create policy booking_change_staff_update on public.booking_change_requests
  for update to authenticated using (
    exists(select 1 from public.staff_memberships sm where sm.user_id=auth.uid()
      and sm.brand='studio' and sm.role in ('owner','manager'))
  ) with check (
    exists(select 1 from public.staff_memberships sm where sm.user_id=auth.uid()
      and sm.brand='studio' and sm.role in ('owner','manager'))
  );
grant select on public.booking_change_requests to authenticated;
grant update on public.booking_change_requests to authenticated;

create or replace function public.request_studio_booking_change(
  p_booking_id uuid,
  p_request_type text,
  p_proposed_starts_at timestamptz default null,
  p_customer_note text default null
) returns uuid
language plpgsql security definer set search_path=''
as $$
declare
  actor uuid := auth.uid();
  booking public.bookings%rowtype;
  request_id uuid;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if p_request_type not in ('cancellation','reschedule') then raise exception 'Unsupported booking change'; end if;
  if p_customer_note is not null and char_length(p_customer_note)>1000 then raise exception 'Your note is too long'; end if;

  select * into booking from public.bookings
  where id=p_booking_id and client_id=actor and brand='studio'
    and status in ('requested','confirmed')
  for update;
  if not found then raise exception 'This booking cannot be changed from your account'; end if;
  if booking.starts_at<=now() then raise exception 'A booking that has started cannot be changed'; end if;
  if p_request_type='reschedule' then
    if p_proposed_starts_at is null or p_proposed_starts_at<=now() then
      raise exception 'Choose a future date and time';
    end if;
    if p_proposed_starts_at=booking.starts_at then raise exception 'Choose a different date and time'; end if;
  elsif p_proposed_starts_at is not null then
    raise exception 'Cancellation requests do not take a proposed date';
  end if;

  insert into public.booking_change_requests(booking_id,client_id,request_type,proposed_starts_at,customer_note)
  values(p_booking_id,actor,p_request_type,p_proposed_starts_at,nullif(btrim(p_customer_note),''))
  returning id into request_id;
  return request_id;
exception when unique_violation then
  raise exception 'There is already a pending change request for this booking';
end;
$$;
revoke all on function public.request_studio_booking_change(uuid,text,timestamptz,text) from public;
grant execute on function public.request_studio_booking_change(uuid,text,timestamptz,text) to authenticated;

create or replace function public.review_studio_booking_change(
  p_request_id uuid,
  p_decision text,
  p_staff_note text default null
) returns boolean
language plpgsql security definer set search_path=''
as $$
declare
  actor uuid := auth.uid();
  change public.booking_change_requests%rowtype;
  booking public.bookings%rowtype;
  duration_mins integer;
  next_end timestamptz;
begin
  if actor is null or not exists(
    select 1 from public.staff_memberships sm where sm.user_id=actor
      and sm.brand='studio' and sm.role in ('owner','manager')
  ) then raise exception 'Studio manager permission required'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  if p_staff_note is not null and char_length(p_staff_note)>1000 then raise exception 'Staff note is too long'; end if;

  select * into change from public.booking_change_requests
  where id=p_request_id and status='pending' for update;
  if not found then raise exception 'Pending change request not found'; end if;
  select * into booking from public.bookings where id=change.booking_id and brand='studio' for update;
  if not found then raise exception 'Booking not found'; end if;

  if p_decision='approved' then
    if booking.status not in ('requested','confirmed') or booking.starts_at<=now() then
      raise exception 'Booking is no longer eligible for a change';
    end if;
    if change.request_type='cancellation' then
      update public.bookings set status='cancelled' where id=booking.id;
    else
      select coalesce(sc.duration_minutes,extract(epoch from (booking.ends_at-booking.starts_at))/60)::integer
        into duration_mins from public.session_categories sc where sc.id=booking.category_id;
      if duration_mins is null then duration_mins:=greatest(1,extract(epoch from (booking.ends_at-booking.starts_at))/60)::integer; end if;
      next_end:=change.proposed_starts_at+make_interval(mins=>duration_mins);
      if booking.assigned_photographer is not null and exists(
        select 1 from public.bookings other
        where other.id<>booking.id and other.assigned_photographer=booking.assigned_photographer
          and other.status in ('confirmed','shot','editing')
          and tstzrange(other.starts_at,other.ends_at,'[)') && tstzrange(change.proposed_starts_at,next_end,'[)')
      ) then raise exception 'The assigned photographer is not available at the requested time'; end if;
      update public.bookings set starts_at=change.proposed_starts_at,ends_at=next_end where id=booking.id;
    end if;
  end if;

  update public.booking_change_requests set status=p_decision,staff_note=nullif(btrim(p_staff_note),''),
    reviewed_by=actor,reviewed_at=now() where id=change.id;
  return true;
end;
$$;
revoke all on function public.review_studio_booking_change(uuid,text,text) from public;
grant execute on function public.review_studio_booking_change(uuid,text,text) to authenticated;

comment on table public.booking_change_requests is
  'Customer-requested cancellation/reschedule workflow. Staff approval is mandatory; refunds for already-paid deposits are handled separately.';
