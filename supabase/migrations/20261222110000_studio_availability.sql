-- Batch 2: manager-configurable studio hours, capacity and blackout windows.
-- No default opening hours are assumed; managers must configure the real studio schedule.
create table if not exists public.studio_availability_rules (
  weekday smallint primary key check (weekday between 0 and 6),
  opens_at time not null,
  closes_at time not null,
  slot_interval_minutes integer not null default 30 check (slot_interval_minutes between 15 and 240),
  capacity integer not null default 1 check (capacity between 1 and 10),
  is_active boolean not null default true,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  check (closes_at > opens_at)
);
create table if not exists public.studio_blackout_windows (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  label text not null default 'Unavailable',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists studio_blackout_window_range_idx
  on public.studio_blackout_windows using gist(tstzrange(starts_at,ends_at,'[)'));
alter table public.studio_availability_rules enable row level security;
alter table public.studio_blackout_windows enable row level security;
create policy studio_availability_staff_read on public.studio_availability_rules
  for select to authenticated using (exists(
    select 1 from public.staff_memberships sm where sm.user_id=auth.uid()
      and sm.brand='studio' and sm.role in ('owner','manager','photographer','editor','support_agent')
  ));
create policy studio_availability_staff_manage on public.studio_availability_rules
  for all to authenticated using (exists(
    select 1 from public.staff_memberships sm where sm.user_id=auth.uid()
      and sm.brand='studio' and sm.role in ('owner','manager')
  )) with check (exists(
    select 1 from public.staff_memberships sm where sm.user_id=auth.uid()
      and sm.brand='studio' and sm.role in ('owner','manager')
  ));
create policy studio_blackouts_staff_read on public.studio_blackout_windows
  for select to authenticated using (exists(
    select 1 from public.staff_memberships sm where sm.user_id=auth.uid()
      and sm.brand='studio' and sm.role in ('owner','manager','photographer','editor','support_agent')
  ));
create policy studio_blackouts_staff_manage on public.studio_blackout_windows
  for all to authenticated using (exists(
    select 1 from public.staff_memberships sm where sm.user_id=auth.uid()
      and sm.brand='studio' and sm.role in ('owner','manager')
  )) with check (created_by=auth.uid() and exists(
    select 1 from public.staff_memberships sm where sm.user_id=auth.uid()
      and sm.brand='studio' and sm.role in ('owner','manager')
  ));
grant select on public.studio_availability_rules,public.studio_blackout_windows to authenticated;
grant insert,update,delete on public.studio_availability_rules,public.studio_blackout_windows to authenticated;

create or replace function public.get_studio_available_slots(p_category_id uuid,p_date date)
returns table(starts_at timestamptz,ends_at timestamptz,remaining_capacity integer)
language plpgsql stable security definer set search_path=''
as $$
declare
  rule public.studio_availability_rules%rowtype;
  duration_mins integer;
  day_open timestamptz;
  day_close timestamptz;
  candidate timestamptz;
  used_capacity integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_date is null or p_date < (now() at time zone 'Africa/Lagos')::date then
    raise exception 'Choose today or a future date';
  end if;
  select * into rule from public.studio_availability_rules
    where weekday=extract(dow from p_date)::smallint and is_active=true;
  if not found then return; end if;
  select sc.duration_minutes into duration_mins from public.session_categories sc
    where sc.id=p_category_id and sc.brand='studio' and sc.is_active=true;
  if duration_mins is null then raise exception 'Studio package is unavailable'; end if;
  day_open:=(p_date::timestamp+rule.opens_at) at time zone 'Africa/Lagos';
  day_close:=(p_date::timestamp+rule.closes_at) at time zone 'Africa/Lagos';
  for candidate in
    select slot_start from generate_series(day_open,day_close-make_interval(mins=>duration_mins),
      make_interval(mins=>rule.slot_interval_minutes)) as slots(slot_start)
  loop
    if candidate<=now() then continue; end if;
    if exists(select 1 from public.studio_blackout_windows bw
      where tstzrange(bw.starts_at,bw.ends_at,'[)') && tstzrange(candidate,candidate+make_interval(mins=>duration_mins),'[)')) then
      continue;
    end if;
    select count(*)::integer into used_capacity from public.bookings b
      where b.brand='studio' and b.status in ('requested','confirmed','shot','editing')
        and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(candidate,candidate+make_interval(mins=>duration_mins),'[)');
    if used_capacity<rule.capacity then
      starts_at:=candidate;
      ends_at:=candidate+make_interval(mins=>duration_mins);
      remaining_capacity:=rule.capacity-used_capacity;
      return next;
    end if;
  end loop;
end;
$$;
revoke all on function public.get_studio_available_slots(uuid,date) from public;
grant execute on function public.get_studio_available_slots(uuid,date) to authenticated;

-- Enforce the configured schedule and capacity again at booking creation.
-- The weekday rule row is locked so simultaneous requests cannot exceed its capacity.
create or replace function public.request_studio_booking(
  p_category_id uuid,
  p_starts_at timestamptz,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path=''
as $$
declare
  actor uuid:=auth.uid();
  category public.session_categories%rowtype;
  rule public.studio_availability_rules%rowtype;
  booking_id uuid;
  local_start timestamp;
  local_date date;
  local_time time;
  ends_at timestamptz;
  used_capacity integer;
  offset_seconds numeric;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if p_starts_at is null or p_starts_at<=now() then raise exception 'Choose a future date and time'; end if;
  if p_notes is not null and char_length(p_notes)>1200 then raise exception 'Booking notes are too long'; end if;
  select * into category from public.session_categories
    where id=p_category_id and brand='studio' and is_active=true;
  if not found then raise exception 'This studio package is not available'; end if;

  local_start:=p_starts_at at time zone 'Africa/Lagos';
  local_date:=local_start::date;
  local_time:=local_start::time;
  select * into rule from public.studio_availability_rules
    where weekday=extract(dow from local_date)::smallint and is_active=true
    for update;
  if not found then raise exception 'The studio has not opened bookings for this day'; end if;
  if local_time<rule.opens_at or local_time>=rule.closes_at then
    raise exception 'The selected time is outside studio opening hours';
  end if;
  offset_seconds:=extract(epoch from (local_time-rule.opens_at));
  if offset_seconds<0 or mod(offset_seconds,rule.slot_interval_minutes*60)<>0 then
    raise exception 'Choose one of the available studio time slots';
  end if;

  ends_at:=p_starts_at+make_interval(mins=>category.duration_minutes);
  if (ends_at at time zone 'Africa/Lagos')::time>rule.closes_at then
    raise exception 'This package would finish after studio closing time';
  end if;
  if exists(select 1 from public.studio_blackout_windows bw
    where tstzrange(bw.starts_at,bw.ends_at,'[)') && tstzrange(p_starts_at,ends_at,'[)')) then
    raise exception 'The studio is unavailable at the selected time';
  end if;
  select count(*)::integer into used_capacity from public.bookings b
    where b.brand='studio' and b.status in ('requested','confirmed','shot','editing')
      and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(p_starts_at,ends_at,'[)');
  if used_capacity>=rule.capacity then raise exception 'This time slot has just been taken. Choose another available time'; end if;
  insert into public.bookings(client_id,brand,category_id,starts_at,ends_at,status,total_kobo,deposit_due_kobo,notes)
  values(actor,'studio',category.id,p_starts_at,ends_at,'requested',category.price_kobo,category.deposit_kobo,nullif(btrim(p_notes),''))
  returning id into booking_id;
  return booking_id;
end;
$$;
revoke all on function public.request_studio_booking(uuid,timestamptz,text) from public;
grant execute on function public.request_studio_booking(uuid,timestamptz,text) to authenticated;

comment on table public.studio_availability_rules is
  'Manager-configured weekly Dignified Media opening hours and appointment capacity in Africa/Lagos time. No hours are assumed until configured.';
comment on table public.studio_blackout_windows is
  'Manager-managed studio closures and unavailable periods, evaluated by booking and availability RPCs.';

-- Revalidate reschedules against the same configured hours, blackouts and capacity.
create or replace function public.review_studio_booking_change(
  p_request_id uuid,
  p_decision text,
  p_staff_note text default null
) returns boolean
language plpgsql security definer set search_path=''
as $$
declare
  actor uuid:=auth.uid();
  change public.booking_change_requests%rowtype;
  booking public.bookings%rowtype;
  rule public.studio_availability_rules%rowtype;
  duration_mins integer;
  next_end timestamptz;
  local_start timestamp;
  local_date date;
  local_time time;
  offset_seconds numeric;
  used_capacity integer;
begin
  if actor is null or not exists(select 1 from public.staff_memberships sm
    where sm.user_id=actor and sm.brand='studio' and sm.role in ('owner','manager')) then
    raise exception 'Studio manager permission required';
  end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  if p_staff_note is not null and char_length(p_staff_note)>1000 then raise exception 'Staff note is too long'; end if;
  select * into change from public.booking_change_requests where id=p_request_id and status='pending' for update;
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
      local_start:=change.proposed_starts_at at time zone 'Africa/Lagos';
      local_date:=local_start::date;
      local_time:=local_start::time;
      select * into rule from public.studio_availability_rules
        where weekday=extract(dow from local_date)::smallint and is_active=true for update;
      if not found then raise exception 'Studio availability is not configured for the requested day'; end if;
      offset_seconds:=extract(epoch from (local_time-rule.opens_at));
      if local_time<rule.opens_at or local_time>=rule.closes_at or offset_seconds<0
        or mod(offset_seconds,rule.slot_interval_minutes*60)<>0 then
        raise exception 'The requested time is outside the studio booking schedule';
      end if;
      next_end:=change.proposed_starts_at+make_interval(mins=>duration_mins);
      if (next_end at time zone 'Africa/Lagos')::time>rule.closes_at then
        raise exception 'This package would finish after studio closing time';
      end if;
      if exists(select 1 from public.studio_blackout_windows bw
        where tstzrange(bw.starts_at,bw.ends_at,'[)') && tstzrange(change.proposed_starts_at,next_end,'[)')) then
        raise exception 'The studio is unavailable at the requested time';
      end if;
      select count(*)::integer into used_capacity from public.bookings other
        where other.id<>booking.id and other.brand='studio'
          and other.status in ('requested','confirmed','shot','editing')
          and tstzrange(other.starts_at,other.ends_at,'[)') && tstzrange(change.proposed_starts_at,next_end,'[)');
      if used_capacity>=rule.capacity then raise exception 'The requested time slot is no longer available'; end if;
      if booking.assigned_photographer is not null and exists(
        select 1 from public.bookings other where other.id<>booking.id
          and other.assigned_photographer=booking.assigned_photographer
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
