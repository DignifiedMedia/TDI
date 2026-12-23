-- Booking add-ons and protected photographer scheduling.
-- Prices and durations are snapshotted per booking; catalog edits never rewrite old orders.

create table if not exists public.studio_add_ons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 80),
  description text,
  price_kobo bigint not null default 0 check (price_kobo >= 0),
  deposit_kobo bigint not null default 0 check (deposit_kobo >= 0 and deposit_kobo <= price_kobo),
  extra_duration_minutes integer not null default 0 check (extra_duration_minutes between 0 and 240),
  is_active boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists studio_add_ons_name_lower_uidx on public.studio_add_ons(lower(name));
create index if not exists studio_add_ons_active_name_idx on public.studio_add_ons(is_active, name);

create table if not exists public.studio_booking_add_ons (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  add_on_id uuid references public.studio_add_ons(id) on delete set null,
  add_on_name text not null,
  price_kobo bigint not null check (price_kobo >= 0),
  deposit_kobo bigint not null check (deposit_kobo >= 0 and deposit_kobo <= price_kobo),
  extra_duration_minutes integer not null check (extra_duration_minutes between 0 and 240),
  created_at timestamptz not null default now(),
  unique (booking_id, add_on_name)
);
create index if not exists studio_booking_add_ons_booking_idx on public.studio_booking_add_ons(booking_id);

alter table public.bookings
  add column if not exists add_on_total_kobo bigint not null default 0 check (add_on_total_kobo >= 0),
  add column if not exists add_on_duration_minutes integer not null default 0 check (add_on_duration_minutes between 0 and 2400);

alter table public.studio_add_ons enable row level security;
alter table public.studio_booking_add_ons enable row level security;

drop policy if exists studio_add_ons_read_active on public.studio_add_ons;
create policy studio_add_ons_read_active on public.studio_add_ons
  for select to authenticated using (is_active or exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = (select auth.uid()) and sm.brand = 'studio' and sm.role in ('owner','manager')
  ));
drop policy if exists studio_add_ons_manager_manage on public.studio_add_ons;
create policy studio_add_ons_manager_manage on public.studio_add_ons
  for all to authenticated using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = (select auth.uid()) and sm.brand = 'studio' and sm.role in ('owner','manager')
  )) with check (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = (select auth.uid()) and sm.brand = 'studio' and sm.role in ('owner','manager')
  ));

drop policy if exists studio_booking_add_ons_customer_read on public.studio_booking_add_ons;
create policy studio_booking_add_ons_customer_read on public.studio_booking_add_ons
  for select to authenticated using (exists (
    select 1 from public.bookings b where b.id = booking_id and b.client_id = (select auth.uid())
  ));
drop policy if exists studio_booking_add_ons_staff_read on public.studio_booking_add_ons;
create policy studio_booking_add_ons_staff_read on public.studio_booking_add_ons
  for select to authenticated using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
      and sm.role in ('owner','manager','photographer','editor','support_agent')
  ));

grant select on public.studio_add_ons, public.studio_booking_add_ons to authenticated;
grant insert, update, delete on public.studio_add_ons to authenticated;
revoke insert, update, delete on public.studio_booking_add_ons from anon, authenticated;

-- One photographer cannot be allocated to overlapping studio shoots. This protects
-- assignment, status changes and approved reschedules, not just the admin UI.
do $$
begin
  if exists (
    select 1
    from public.bookings a
    join public.bookings b on a.id < b.id
      and a.assigned_photographer_id = b.assigned_photographer_id
      and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(b.starts_at,b.ends_at,'[)')
    where a.brand = 'studio' and b.brand = 'studio'
      and a.assigned_photographer_id is not null
      and a.status in ('requested','confirmed','shot','editing')
      and b.status in ('requested','confirmed','shot','editing')
  ) then
    raise exception 'Resolve existing overlapping photographer assignments before applying the studio calendar migration';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'studio_bookings_no_photographer_overlap') then
    alter table public.bookings
      add constraint studio_bookings_no_photographer_overlap
      exclude using gist (
        assigned_photographer_id with =,
        tstzrange(starts_at,ends_at,'[)') with &&
      )
      where (brand = 'studio' and assigned_photographer_id is not null
        and status in ('requested','confirmed','shot','editing'));
  end if;
end $$;

create or replace function public.assign_studio_photographer(
  p_booking_id uuid,
  p_photographer_id uuid
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target_booking public.bookings%rowtype;
begin
  if actor is null or not exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = actor and sm.brand = 'studio' and sm.role in ('owner','manager')
  ) then raise exception 'Only studio owners and managers can assign photographers'; end if;

  select * into target_booking from public.bookings
  where id = p_booking_id and brand = 'studio' for update;
  if not found or target_booking.status not in ('requested','confirmed') then
    raise exception 'Booking cannot be assigned in its current state';
  end if;

  if p_photographer_id is not null then
    if not exists (
      select 1 from public.staff_memberships sm
      where sm.user_id = p_photographer_id and sm.brand = 'studio'
        and sm.role in ('photographer','owner','manager')
    ) then raise exception 'Selected user is not an active studio photographer'; end if;

    perform pg_advisory_xact_lock(hashtextextended(p_photographer_id::text, 0));
    if exists (
      select 1 from public.bookings b
      where b.id <> p_booking_id and b.brand = 'studio'
        and b.assigned_photographer_id = p_photographer_id
        and b.status in ('requested','confirmed','shot','editing')
        and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(target_booking.starts_at,target_booking.ends_at,'[)')
    ) then raise exception 'This photographer already has a shoot during that time'; end if;
  end if;

  update public.bookings
  set assigned_photographer_id = p_photographer_id,
      photographer_assigned_by = actor,
      photographer_assigned_at = case when p_photographer_id is null then null else now() end
  where id = p_booking_id;
  return true;
exception when exclusion_violation then
  raise exception 'This photographer already has a shoot during that time';
end;
$$;
revoke all on function public.assign_studio_photographer(uuid,uuid) from public, anon;
grant execute on function public.assign_studio_photographer(uuid,uuid) to authenticated;

-- Extend availability windows by the chosen add-ons. Keep the old two-argument
-- function as a compatibility wrapper for older app clients.
drop function if exists public.get_studio_available_slots(uuid,date);
create or replace function public.get_studio_available_slots(
  p_category_id uuid, p_date date, p_add_on_ids uuid[]
) returns table(starts_at timestamptz, ends_at timestamptz, remaining_capacity integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  rule public.studio_availability_rules%rowtype;
  duration_mins integer;
  addon_count integer;
  addon_duration integer := 0;
  requested_count integer := coalesce(cardinality(p_add_on_ids),0);
  day_open timestamptz;
  day_close timestamptz;
  candidate timestamptz;
  used_capacity integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if requested_count > 10 then raise exception 'Choose no more than 10 booking add-ons'; end if;
  if requested_count <> coalesce(cardinality(array(select distinct unnest(coalesce(p_add_on_ids,'{}'::uuid[])))),0) then
    raise exception 'A booking add-on was selected more than once';
  end if;
  if p_date is null or p_date < (now() at time zone 'Africa/Lagos')::date then
    raise exception 'Choose today or a future date';
  end if;
  select * into rule from public.studio_availability_rules
    where weekday = extract(dow from p_date)::smallint and is_active = true;
  if not found then return; end if;
  select sc.duration_minutes into duration_mins from public.session_categories sc
    where sc.id = p_category_id and sc.brand = 'studio' and sc.is_active = true;
  if duration_mins is null then raise exception 'Studio package is unavailable'; end if;
  select count(*)::integer, coalesce(sum(a.extra_duration_minutes),0)::integer
    into addon_count, addon_duration
  from public.studio_add_ons a
  where a.id = any(coalesce(p_add_on_ids,'{}'::uuid[])) and a.is_active = true;
  if addon_count <> requested_count then raise exception 'One or more selected add-ons are unavailable'; end if;
  duration_mins := duration_mins + addon_duration;
  day_open := (p_date::timestamp + rule.opens_at) at time zone 'Africa/Lagos';
  day_close := (p_date::timestamp + rule.closes_at) at time zone 'Africa/Lagos';
  for candidate in
    select slot_start from generate_series(day_open,day_close-make_interval(mins=>duration_mins),
      make_interval(mins=>rule.slot_interval_minutes)) as slots(slot_start)
  loop
    if candidate <= now() then continue; end if;
    if exists(select 1 from public.studio_blackout_windows bw
      where tstzrange(bw.starts_at,bw.ends_at,'[)') && tstzrange(candidate,candidate+make_interval(mins=>duration_mins),'[)')) then
      continue;
    end if;
    select count(*)::integer into used_capacity from public.bookings b
      where b.brand='studio' and b.status in ('requested','confirmed','shot','editing')
        and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(candidate,candidate+make_interval(mins=>duration_mins),'[)'));
    if used_capacity < rule.capacity then
      starts_at := candidate; ends_at := candidate+make_interval(mins=>duration_mins);
      remaining_capacity := rule.capacity-used_capacity; return next;
    end if;
  end loop;
end;
$$;
revoke all on function public.get_studio_available_slots(uuid,date,uuid[]) from public, anon;
grant execute on function public.get_studio_available_slots(uuid,date,uuid[]) to authenticated;

create or replace function public.get_studio_available_slots(p_category_id uuid,p_date date)
returns table(starts_at timestamptz,ends_at timestamptz,remaining_capacity integer)
language sql stable security definer set search_path = ''
as $$
  select * from public.get_studio_available_slots(p_category_id,p_date,'{}'::uuid[]);
$$;
revoke all on function public.get_studio_available_slots(uuid,date) from public, anon;
grant execute on function public.get_studio_available_slots(uuid,date) to authenticated;

-- A booking request stores add-on snapshots and prices in the same transaction
-- as the booking and any reserved-voucher redemption.
create or replace function public.request_studio_booking(
  p_category_id uuid, p_starts_at timestamptz, p_notes text, p_add_on_ids uuid[]
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  category public.session_categories%rowtype;
  rule public.studio_availability_rules%rowtype;
  redemption public.studio_voucher_redemptions%rowtype;
  voucher public.studio_vouchers%rowtype;
  created_booking_id uuid;
  local_start timestamp;
  local_date date;
  local_time time;
  ends_at timestamptz;
  total_duration integer;
  addon_count integer;
  requested_count integer := coalesce(cardinality(p_add_on_ids),0);
  addon_price bigint := 0;
  addon_deposit bigint := 0;
  addon_duration integer := 0;
  gross_total bigint;
  gross_deposit bigint;
  used_capacity integer;
  offset_seconds numeric;
  discount bigint := 0;
  final_total bigint;
  final_deposit bigint;
  redeemed_id uuid;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if p_starts_at is null or p_starts_at <= now() then raise exception 'Choose a future date and time'; end if;
  if p_notes is not null and char_length(p_notes) > 1200 then raise exception 'Booking notes are too long'; end if;
  if requested_count > 10 then raise exception 'Choose no more than 10 booking add-ons'; end if;
  if requested_count <> coalesce(cardinality(array(select distinct unnest(coalesce(p_add_on_ids,'{}'::uuid[])))),0) then
    raise exception 'A booking add-on was selected more than once';
  end if;
  -- Freeze selected catalogue rows while their price/deposit/duration are snapshotted.
  perform a.id from public.studio_add_ons a
    where a.id = any(coalesce(p_add_on_ids,'{}'::uuid[]))
    order by a.id for share;
  select * into category from public.session_categories
    where id=p_category_id and brand='studio' and is_active=true;
  if not found then raise exception 'This studio package is not available'; end if;

  select count(*)::integer, coalesce(sum(a.price_kobo),0)::bigint,
    coalesce(sum(a.deposit_kobo),0)::bigint, coalesce(sum(a.extra_duration_minutes),0)::integer
    into addon_count, addon_price, addon_deposit, addon_duration
  from public.studio_add_ons a
  where a.id = any(coalesce(p_add_on_ids,'{}'::uuid[])) and a.is_active = true;
  if addon_count <> requested_count then raise exception 'One or more selected add-ons are unavailable'; end if;
  total_duration := category.duration_minutes + addon_duration;
  if total_duration > 1440 then raise exception 'The selected extras make this booking too long'; end if;
  gross_total := category.price_kobo + addon_price;
  gross_deposit := category.deposit_kobo + addon_deposit;

  local_start := p_starts_at at time zone 'Africa/Lagos';
  local_date := local_start::date;
  local_time := local_start::time;
  select * into rule from public.studio_availability_rules
    where weekday=extract(dow from local_date)::smallint and is_active=true for update;
  if not found then raise exception 'The studio has not opened bookings for this day'; end if;
  if local_time < rule.opens_at or local_time >= rule.closes_at then
    raise exception 'The selected time is outside studio opening hours';
  end if;
  offset_seconds := extract(epoch from (local_time-rule.opens_at));
  if offset_seconds < 0 or mod(offset_seconds,rule.slot_interval_minutes*60) <> 0 then
    raise exception 'Choose one of the available studio time slots';
  end if;

  ends_at := p_starts_at + make_interval(mins=>total_duration);
  if (ends_at at time zone 'Africa/Lagos')::time > rule.closes_at then
    raise exception 'This package and its extras would finish after studio closing time';
  end if;
  if exists(select 1 from public.studio_blackout_windows bw
    where tstzrange(bw.starts_at,bw.ends_at,'[)') && tstzrange(p_starts_at,ends_at,'[)')) then
    raise exception 'The studio is unavailable at the selected time';
  end if;
  select count(*)::integer into used_capacity from public.bookings b
    where b.brand='studio' and b.status in ('requested','confirmed','shot','editing')
      and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(p_starts_at,ends_at,'[)'));
  if used_capacity >= rule.capacity then raise exception 'This time slot has just been taken. Choose another available time'; end if;

  update public.studio_voucher_redemptions
    set status='released' where user_id=actor and status='reserved' and reserved_until<=now();
  select * into redemption from public.studio_voucher_redemptions
    where user_id=actor and status='reserved' and reserved_until>now() for update;
  if found then
    select * into voucher from public.studio_vouchers where id=redemption.voucher_id for update;
    if not found or not voucher.is_active or (voucher.expires_at is not null and voucher.expires_at<=now()) then
      raise exception 'Your reserved voucher is no longer active. Remove it and try another code';
    end if;
    if gross_total < redemption.minimum_booking_kobo then
      raise exception 'This package and its extras do not meet the voucher minimum spend';
    end if;
    if redemption.discount_type='fixed' then
      discount := least(gross_total,redemption.discount_value);
    else
      discount := round(gross_total*redemption.discount_value/100.0)::bigint;
      if redemption.max_discount_kobo is not null then discount := least(discount,redemption.max_discount_kobo); end if;
      discount := least(gross_total,discount);
    end if;
    final_total := greatest(0,gross_total-discount);
    if gross_total > 0 then
      final_deposit := least(final_total,round(gross_deposit*(final_total::numeric/gross_total))::bigint);
    else final_deposit := 0; end if;
    redeemed_id := redemption.id;
  else
    final_total := gross_total;
    final_deposit := gross_deposit;
  end if;

  insert into public.bookings(
    client_id,brand,category_id,starts_at,ends_at,status,total_kobo,deposit_due_kobo,
    notes,discount_kobo,voucher_redemption_id,add_on_total_kobo,add_on_duration_minutes
  ) values (
    actor,'studio',category.id,p_starts_at,ends_at,'requested',final_total,final_deposit,
    nullif(btrim(p_notes),''),discount,redeemed_id,addon_price,addon_duration
  ) returning id into created_booking_id;

  insert into public.studio_booking_add_ons(
    booking_id,add_on_id,add_on_name,price_kobo,deposit_kobo,extra_duration_minutes
  )
  select created_booking_id,a.id,a.name,a.price_kobo,a.deposit_kobo,a.extra_duration_minutes
  from public.studio_add_ons a
  where a.id = any(coalesce(p_add_on_ids,'{}'::uuid[])) and a.is_active = true;

  if redeemed_id is not null then
    update public.studio_voucher_redemptions set status='applied',booking_id=created_booking_id,
      discount_kobo=discount,applied_at=now()
      where id=redeemed_id and status='reserved';
  end if;
  return created_booking_id;
end;
$$;
revoke all on function public.request_studio_booking(uuid,timestamptz,text,uuid[]) from public, anon;
grant execute on function public.request_studio_booking(uuid,timestamptz,text,uuid[]) to authenticated;

-- Compatibility for clients that still request a package without add-ons.
create or replace function public.request_studio_booking(
  p_category_id uuid,p_starts_at timestamptz,p_notes text default null
) returns uuid
language sql security definer set search_path = ''
as $$
  select public.request_studio_booking(p_category_id,p_starts_at,p_notes,'{}'::uuid[]);
$$;
revoke all on function public.request_studio_booking(uuid,timestamptz,text) from public, anon;
grant execute on function public.request_studio_booking(uuid,timestamptz,text) to authenticated;

comment on table public.studio_add_ons is 'Manager-managed optional booking extras with their own prices, deposits and appointment durations.';
comment on table public.studio_booking_add_ons is 'Immutable booking-time snapshots of add-on names, prices, deposits and duration.';
comment on column public.bookings.add_on_duration_minutes is 'Additional booked duration from selected studio add-ons.';
