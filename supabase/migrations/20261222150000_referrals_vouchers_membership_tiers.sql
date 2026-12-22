-- Batch 4: referrals, booking vouchers and tiered Dignified Coins membership.
-- All rewards and discounts are issued/consumed in PostgreSQL transactions.
alter table public.studio_loyalty_settings
  add column if not exists referral_referrer_coins integer not null default 150,
  add column if not exists referral_referred_coins integer not null default 150;
alter table public.studio_loyalty_settings
  drop constraint if exists studio_loyalty_settings_referrer_reward_check;
alter table public.studio_loyalty_settings
  add constraint studio_loyalty_settings_referrer_reward_check
  check (referral_referrer_coins between 0 and 10000);
alter table public.studio_loyalty_settings
  drop constraint if exists studio_loyalty_settings_referred_reward_check;
alter table public.studio_loyalty_settings
  add constraint studio_loyalty_settings_referred_reward_check
  check (referral_referred_coins between 0 and 10000);

create table if not exists public.studio_membership_tiers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_-]{2,24}$'),
  name text not null check (char_length(btrim(name)) between 2 and 48),
  min_completed_sessions integer not null check (min_completed_sessions >= 0),
  coin_bonus_percent integer not null default 0 check (coin_bonus_percent between 0 and 100),
  benefits jsonb not null default '[]'::jsonb check (jsonb_typeof(benefits) = 'array'),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);
create unique index if not exists studio_membership_tiers_min_sessions_uidx
  on public.studio_membership_tiers(min_completed_sessions);
insert into public.studio_membership_tiers(code,name,min_completed_sessions,coin_bonus_percent,benefits,sort_order)
values
 ('bronze','Bronze',0,0,'["Earn Dignified Coins on completed sessions","Private gallery access"]'::jsonb,10),
 ('silver','Silver',3,10,'["10% bonus Dignified Coins","Priority booking assistance"]'::jsonb,20),
 ('gold','Gold',7,20,'["20% bonus Dignified Coins","Priority booking assistance","Early access to selected studio offers"]'::jsonb,30),
 ('platinum','Platinum',15,30,'["30% bonus Dignified Coins","Priority booking assistance","Early access to selected studio offers","Complimentary annual studio consultation"]'::jsonb,40)
on conflict (code) do nothing;

create table if not exists public.studio_referral_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  code text not null unique check (code ~ '^[A-F0-9]{10}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.studio_referrals (
  id uuid primary key default gen_random_uuid(),
  referral_code_id uuid not null references public.studio_referral_codes(id),
  referrer_user_id uuid not null references public.profiles(id) on delete cascade,
  referred_user_id uuid not null unique references public.profiles(id) on delete cascade,
  qualifying_booking_id uuid unique references public.bookings(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','rewarded','rejected')),
  referrer_reward_coins integer not null check (referrer_reward_coins >= 0),
  referred_reward_coins integer not null check (referred_reward_coins >= 0),
  created_at timestamptz not null default now(),
  qualified_at timestamptz,
  check (referrer_user_id <> referred_user_id)
);
create index if not exists studio_referrals_referrer_created_idx
  on public.studio_referrals(referrer_user_id,created_at desc);
create index if not exists studio_referrals_referred_created_idx
  on public.studio_referrals(referred_user_id,created_at desc);
create policy studio_referrals_staff_read on public.studio_referrals
  for select to authenticated using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id=(select auth.uid()) and sm.brand='studio' and sm.role in ('owner','manager','support_agent')
  ));

create table if not exists public.studio_vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{4,24}$'),
  discount_type text not null check (discount_type in ('fixed','percent')),
  discount_value bigint not null check (discount_value > 0),
  minimum_booking_kobo bigint not null default 0 check (minimum_booking_kobo >= 0),
  max_discount_kobo bigint check (max_discount_kobo is null or max_discount_kobo > 0),
  max_redemptions integer not null default 100 check (max_redemptions between 1 and 100000),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value between 1 and 100),
  check (expires_at is null or expires_at > starts_at)
);
create table if not exists public.studio_voucher_redemptions (
  id uuid primary key default gen_random_uuid(),
  voucher_id uuid not null references public.studio_vouchers(id),
  user_id uuid not null references public.profiles(id) on delete cascade,
  voucher_code text not null,
  discount_type text not null check (discount_type in ('fixed','percent')),
  discount_value bigint not null check (discount_value > 0),
  minimum_booking_kobo bigint not null default 0,
  max_discount_kobo bigint,
  discount_kobo bigint not null default 0 check (discount_kobo >= 0),
  status text not null default 'reserved' check (status in ('reserved','applied','released')),
  reserved_until timestamptz not null,
  booking_id uuid unique references public.bookings(id) on delete set null,
  created_at timestamptz not null default now(),
  applied_at timestamptz
);
create unique index if not exists studio_voucher_one_active_reservation
  on public.studio_voucher_redemptions(user_id) where status = 'reserved';
create index if not exists studio_voucher_redemptions_voucher_status_idx
  on public.studio_voucher_redemptions(voucher_id,status,reserved_until);
create index if not exists studio_voucher_redemptions_user_created_idx
  on public.studio_voucher_redemptions(user_id,created_at desc);

alter table public.bookings
  add column if not exists discount_kobo bigint not null default 0 check (discount_kobo >= 0),
  add column if not exists voucher_redemption_id uuid references public.studio_voucher_redemptions(id);

create unique index if not exists coin_ledger_referral_once
  on public.coin_ledger(user_id,booking_id) where entry_type = 'referral_reward';
alter table public.coin_ledger
  drop constraint if exists coin_ledger_entry_type_check;
alter table public.coin_ledger
  add constraint coin_ledger_entry_type_check
  check (entry_type in ('session_reward','photo_redownload','staff_adjustment','referral_reward'));

alter table public.studio_membership_tiers enable row level security;
alter table public.studio_referral_codes enable row level security;
alter table public.studio_referrals enable row level security;
alter table public.studio_vouchers enable row level security;
alter table public.studio_voucher_redemptions enable row level security;

create policy studio_membership_tiers_active_read on public.studio_membership_tiers
  for select to authenticated using (is_active);
create policy studio_membership_tiers_staff_read on public.studio_membership_tiers
  for select to authenticated using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id=(select auth.uid()) and sm.brand='studio' and sm.role in ('owner','manager')
  ));
create policy studio_membership_tiers_staff_insert on public.studio_membership_tiers
  for insert to authenticated with check (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id=(select auth.uid()) and sm.brand='studio' and sm.role in ('owner','manager')
  ));
create policy studio_membership_tiers_staff_update on public.studio_membership_tiers
  for update to authenticated using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id=(select auth.uid()) and sm.brand='studio' and sm.role in ('owner','manager')
  )) with check (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id=(select auth.uid()) and sm.brand='studio' and sm.role in ('owner','manager')
  ));

create policy studio_referral_codes_owner_read on public.studio_referral_codes
  for select to authenticated using (user_id=(select auth.uid()));
create policy studio_referrals_participant_read on public.studio_referrals
  for select to authenticated using (
    referrer_user_id=(select auth.uid()) or referred_user_id=(select auth.uid())
  );

create policy studio_vouchers_staff_read on public.studio_vouchers
  for select to authenticated using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id=(select auth.uid()) and sm.brand='studio' and sm.role in ('owner','manager')
  ));
create policy studio_vouchers_staff_insert on public.studio_vouchers
  for insert to authenticated with check (
    created_by=(select auth.uid()) and exists (
      select 1 from public.staff_memberships sm
      where sm.user_id=(select auth.uid()) and sm.brand='studio' and sm.role in ('owner','manager')
    )
  );
create policy studio_vouchers_staff_update on public.studio_vouchers
  for update to authenticated using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id=(select auth.uid()) and sm.brand='studio' and sm.role in ('owner','manager')
  )) with check (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id=(select auth.uid()) and sm.brand='studio' and sm.role in ('owner','manager')
  ));

create policy studio_voucher_redemptions_owner_read on public.studio_voucher_redemptions
  for select to authenticated using (user_id=(select auth.uid()));
create policy studio_voucher_redemptions_staff_read on public.studio_voucher_redemptions
  for select to authenticated using (exists (
    select 1 from public.staff_memberships sm
    where sm.user_id=(select auth.uid()) and sm.brand='studio' and sm.role in ('owner','manager','support_agent')
  ));

grant select on public.studio_membership_tiers to authenticated;
grant insert,update on public.studio_membership_tiers to authenticated;
grant select on public.studio_referral_codes,public.studio_referrals to authenticated;
grant select,insert,update on public.studio_vouchers to authenticated;
grant select on public.studio_voucher_redemptions to authenticated;
grant update on public.studio_loyalty_settings to authenticated;

-- Generate a one-time shareable code for the signed-in customer's referral account.
create or replace function public.ensure_studio_referral_code()
returns text language plpgsql security definer set search_path=''
as $$
declare
  actor uuid:=auth.uid();
  new_code text;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  select code into new_code from public.studio_referral_codes where user_id=actor;
  if new_code is not null then return new_code; end if;
  loop
    new_code:=upper(substr(encode(public.gen_random_bytes(8),'hex'),1,10));
    begin
      insert into public.studio_referral_codes(user_id,code) values(actor,new_code);
      return new_code;
    exception when unique_violation then
      select code into new_code from public.studio_referral_codes where user_id=actor;
      if new_code is not null then return new_code; end if;
    end;
  end loop;
end;
$$;
revoke all on function public.ensure_studio_referral_code() from public,anon;
grant execute on function public.ensure_studio_referral_code() to authenticated;

-- A referral can be attributed only once and only before the new customer's first booking.
create or replace function public.claim_studio_referral(p_code text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare
  actor uuid:=auth.uid();
  code_row public.studio_referral_codes%rowtype;
  referrer_reward integer;
  referred_reward integer;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if p_code is null or char_length(btrim(p_code)) not between 4 and 24 then
    raise exception 'Enter a valid referral code';
  end if;
  select * into code_row from public.studio_referral_codes
  where code=upper(btrim(p_code)) and is_active=true;
  if not found then raise exception 'Referral code not found or inactive'; end if;
  if code_row.user_id=actor then raise exception 'You cannot use your own referral code'; end if;
  if exists(select 1 from public.studio_referrals where referred_user_id=actor) then
    raise exception 'A referral code has already been applied to this account';
  end if;
  if exists(select 1 from public.bookings where client_id=actor and brand='studio') then
    raise exception 'Referral codes must be applied before your first studio booking';
  end if;
  select referral_referrer_coins,referral_referred_coins
    into referrer_reward,referred_reward
    from public.studio_loyalty_settings where id=true;
  insert into public.studio_referrals(
    referral_code_id,referrer_user_id,referred_user_id,status,
    referrer_reward_coins,referred_reward_coins
  ) values (
    code_row.id,code_row.user_id,actor,'pending',
    coalesce(referrer_reward,150),coalesce(referred_reward,150)
  );
  return true;
end;
$$;
revoke all on function public.claim_studio_referral(text) from public,anon;
grant execute on function public.claim_studio_referral(text) to authenticated;

-- The referral reward is paid only when the referred customer's first studio session is marked ready.
create or replace function public.award_studio_referral_coins()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  referral public.studio_referrals%rowtype;
  wallet_row record;
  next_balance integer;
  changed_count integer;
begin
  if new.brand<>'studio' or new.status::text<>'ready' or old.status::text='ready' then return new; end if;
  select * into referral from public.studio_referrals
    where referred_user_id=new.client_id and status='pending' for update;
  if not found then return new; end if;

  update public.studio_referrals
    set status='rewarded',qualifying_booking_id=new.id,qualified_at=now()
    where id=referral.id and status='pending';
  get diagnostics changed_count=row_count;
  if changed_count<>1 then return new; end if;

  for wallet_row in
    select referral.referrer_user_id as user_id,referral.referrer_reward_coins as reward
    union all
    select referral.referred_user_id,referral.referred_reward_coins
    order by user_id
  loop
    if wallet_row.reward<=0 then continue; end if;
    insert into public.coin_wallets(user_id,balance) values(wallet_row.user_id,0)
      on conflict(user_id) do nothing;
    update public.coin_wallets
      set balance=balance+wallet_row.reward,updated_at=now()
      where user_id=wallet_row.user_id
      returning balance into next_balance;
    insert into public.coin_ledger(user_id,booking_id,entry_type,amount,balance_after,note)
    values (
      wallet_row.user_id,new.id,'referral_reward',wallet_row.reward,next_balance,
      case when wallet_row.user_id=referral.referrer_user_id
        then 'Referral reward for a friend completing their first studio session'
        else 'Welcome reward for completing your first referred studio session' end
    );
  end loop;
  return new;
end;
$$;
revoke all on function public.award_studio_referral_coins() from public,anon,authenticated;
drop trigger if exists bookings_award_studio_referral_coins on public.bookings;
create trigger bookings_award_studio_referral_coins
after update of status on public.bookings
for each row execute function public.award_studio_referral_coins();

-- Add a tier-based coin bonus to the existing completed-session award.
create or replace function public.award_studio_session_coins()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  base_reward integer;
  reward integer;
  next_balance integer;
  inserted_count integer;
  completed_count integer;
  bonus_percent integer:=0;
  tier_name text:='Bronze';
begin
  if new.brand<>'studio' or new.status::text<>'ready' or old.status::text='ready' then return new; end if;
  select coins_per_completed_session into base_reward
    from public.studio_loyalty_settings where id=true;
  base_reward:=coalesce(base_reward,0);
  if base_reward<=0 then return new; end if;
  select count(*)::integer into completed_count
    from public.bookings b where b.client_id=new.client_id and b.brand='studio' and b.status::text='ready';
  select t.coin_bonus_percent,t.name into bonus_percent,tier_name
    from public.studio_membership_tiers t
    where t.is_active and t.min_completed_sessions<=completed_count
    order by t.min_completed_sessions desc,t.sort_order desc limit 1;
  bonus_percent:=coalesce(bonus_percent,0);
  reward:=floor(base_reward*(100+bonus_percent)/100.0)::integer;
  if reward<=0 then return new; end if;

  insert into public.coin_wallets(user_id,balance) values(new.client_id,0)
    on conflict(user_id) do nothing;
  select balance into next_balance from public.coin_wallets
    where user_id=new.client_id for update;
  insert into public.coin_ledger(user_id,booking_id,entry_type,amount,balance_after,note)
    values(new.client_id,new.id,'session_reward',reward,next_balance+reward,
      'Completed session reward · '||coalesce(tier_name,'Bronze')||' tier bonus')
    on conflict do nothing;
  get diagnostics inserted_count=row_count;
  if inserted_count=1 then
    update public.coin_wallets set balance=balance+reward,updated_at=now()
      where user_id=new.client_id;
  end if;
  return new;
end;
$$;
revoke all on function public.award_studio_session_coins() from public,anon,authenticated;

-- Customer voucher reservations are single-use, expire after 12 hours and apply automatically
-- to the next booking request. The booking and voucher consumption occur in one transaction.
create or replace function public.reserve_studio_voucher(p_code text)
returns table(code text,discount_type text,discount_value bigint,minimum_booking_kobo bigint,
  max_discount_kobo bigint,reserved_until timestamptz)
language plpgsql security definer set search_path=''
as $$
declare
  actor uuid:=auth.uid();
  voucher public.studio_vouchers%rowtype;
  used_count integer;
  reservation_end timestamptz;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if p_code is null or char_length(btrim(p_code)) not between 4 and 24 then
    raise exception 'Enter a valid voucher code';
  end if;
  update public.studio_voucher_redemptions
    set status='released' where user_id=actor and status='reserved' and reserved_until<=now();
  select * into voucher from public.studio_vouchers v
    where v.code=upper(btrim(p_code)) for update;
  if not found or not voucher.is_active then raise exception 'Voucher not found or inactive'; end if;
  if voucher.starts_at>now() then raise exception 'This voucher is not active yet'; end if;
  if voucher.expires_at is not null and voucher.expires_at<=now() then raise exception 'This voucher has expired'; end if;
  if exists(select 1 from public.studio_voucher_redemptions
    where user_id=actor and status='reserved' and reserved_until>now()) then
    raise exception 'You already have a voucher reserved for your next booking';
  end if;
  select count(*)::integer into used_count from public.studio_voucher_redemptions r
    where r.voucher_id=voucher.id and (
      r.status='applied' or (r.status='reserved' and r.reserved_until>now())
    );
  if used_count>=voucher.max_redemptions then raise exception 'This voucher has reached its redemption limit'; end if;

  reservation_end:=least(now()+interval '12 hours',coalesce(voucher.expires_at,now()+interval '12 hours'));
  insert into public.studio_voucher_redemptions(
    voucher_id,user_id,voucher_code,discount_type,discount_value,minimum_booking_kobo,
    max_discount_kobo,reserved_until,status
  ) values (
    voucher.id,actor,voucher.code,voucher.discount_type,voucher.discount_value,
    voucher.minimum_booking_kobo,voucher.max_discount_kobo,reservation_end,'reserved'
  );
  select r.voucher_code,r.discount_type,r.discount_value,r.minimum_booking_kobo,
    r.max_discount_kobo,r.reserved_until
    into code,discount_type,discount_value,minimum_booking_kobo,max_discount_kobo,reserved_until
    from public.studio_voucher_redemptions r
    where r.user_id=actor and r.status='reserved';
  return next;
end;
$$;
revoke all on function public.reserve_studio_voucher(text) from public,anon;
grant execute on function public.reserve_studio_voucher(text) to authenticated;

create or replace function public.release_studio_voucher()
returns boolean language plpgsql security definer set search_path=''
as $$
declare actor uuid:=auth.uid();
begin
  if actor is null then raise exception 'Authentication required'; end if;
  update public.studio_voucher_redemptions
    set status='released' where user_id=actor and status='reserved';
  return found;
end;
$$;
revoke all on function public.release_studio_voucher() from public,anon;
grant execute on function public.release_studio_voucher() to authenticated;

-- Preserve the existing live schedule/capacity checks while applying a reserved voucher.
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
  redemption public.studio_voucher_redemptions%rowtype;
  voucher public.studio_vouchers%rowtype;
  created_booking_id uuid;
  local_start timestamp;
  local_date date;
  local_time time;
  ends_at timestamptz;
  used_capacity integer;
  offset_seconds numeric;
  discount bigint:=0;
  final_total bigint;
  final_deposit bigint;
  redeemed_id uuid;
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
    where weekday=extract(dow from local_date)::smallint and is_active=true for update;
  if not found then raise exception 'The studio has not opened bookings for this day'; end if;
  if local_time<rule.opens_at or local_time>=rule.closes_at then
    raise exception 'The selected time is outside studio opening hours';
  end if;
  offset_seconds:=extract(epoch from (local_time-rule.opens_at));
  if offset_seconds<0 or mod(offset_seconds,rule.slot_interval_minutes*60)<>0 then
    raise exception 'Choose one of the available studio time slots'; end if;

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
      and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(p_starts_at,ends_at,'[)'));
  if used_capacity>=rule.capacity then raise exception 'This time slot has just been taken. Choose another available time'; end if;

  update public.studio_voucher_redemptions
    set status='released' where user_id=actor and status='reserved' and reserved_until<=now();
  select * into redemption from public.studio_voucher_redemptions
    where user_id=actor and status='reserved' and reserved_until>now()
    for update;
  if found then
    select * into voucher from public.studio_vouchers where id=redemption.voucher_id for update;
    if not found or not voucher.is_active or (voucher.expires_at is not null and voucher.expires_at<=now()) then
      raise exception 'Your reserved voucher is no longer active. Remove it and try another code';
    end if;
    if category.price_kobo<redemption.minimum_booking_kobo then
      raise exception 'This package does not meet the voucher minimum spend';
    end if;
    if redemption.discount_type='fixed' then
      discount:=least(category.price_kobo,redemption.discount_value);
    else
      discount:=round(category.price_kobo*redemption.discount_value/100.0)::bigint;
      if redemption.max_discount_kobo is not null then
        discount:=least(discount,redemption.max_discount_kobo);
      end if;
      discount:=least(category.price_kobo,discount);
    end if;
    final_total:=greatest(0,category.price_kobo-discount);
    if category.price_kobo>0 then
      final_deposit:=least(final_total,round(category.deposit_kobo*(final_total::numeric/category.price_kobo))::bigint);
    else
      final_deposit:=0;
    end if;
    redeemed_id:=redemption.id;
  else
    final_total:=category.price_kobo;
    final_deposit:=category.deposit_kobo;
  end if;

  insert into public.bookings(
    client_id,brand,category_id,starts_at,ends_at,status,total_kobo,deposit_due_kobo,
    notes,discount_kobo,voucher_redemption_id
  ) values (
    actor,'studio',category.id,p_starts_at,ends_at,'requested',final_total,final_deposit,
    nullif(btrim(p_notes),''),discount,redeemed_id
  ) returning id into created_booking_id;

  if redeemed_id is not null then
    update public.studio_voucher_redemptions set status='applied',booking_id=created_booking_id,
      discount_kobo=discount,applied_at=now()
      where id=redeemed_id and status='reserved';
  end if;
  return created_booking_id;
end;
$$;
revoke all on function public.request_studio_booking(uuid,timestamptz,text) from public;
grant execute on function public.request_studio_booking(uuid,timestamptz,text) to authenticated;

comment on table public.studio_membership_tiers is
  'Manager-configurable customer tiers based on completed Dignified Media sessions; tiers add a bonus to earned session coins.';
comment on table public.studio_referrals is
  'One-time customer referrals rewarded only after the referred customer completes a studio session.';
comment on table public.studio_vouchers is
  'Manager-created single-use studio booking discounts, with expiry and redemption limits.';
comment on table public.studio_voucher_redemptions is
  'Customer voucher reservation and atomic booking application history.';
