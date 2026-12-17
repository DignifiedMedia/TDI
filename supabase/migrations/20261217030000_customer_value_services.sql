-- TDI customer value services: Dignified Coins, archive retrieval, cover templates and storage subscriptions.
-- Apply through the reviewed TEST migration pipeline before production deployment.

create table if not exists public.studio_loyalty_settings (
  id boolean primary key default true check (id),
  coins_per_completed_session integer not null default 100 check (coins_per_completed_session >= 0),
  coins_per_photo_redownload integer not null default 10 check (coins_per_photo_redownload > 0),
  updated_at timestamptz not null default now()
);
insert into public.studio_loyalty_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.coin_wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.coin_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  booking_id uuid references public.bookings(id) on delete set null,
  photo_id uuid references public.photos(id) on delete set null,
  entry_type text not null check (entry_type in ('session_reward','photo_redownload','staff_adjustment')),
  amount integer not null check (amount <> 0),
  balance_after integer not null check (balance_after >= 0),
  note text,
  created_at timestamptz not null default now()
);
create unique index if not exists coin_ledger_one_session_reward
  on public.coin_ledger(user_id, booking_id) where entry_type = 'session_reward';
create index if not exists coin_ledger_user_created_idx on public.coin_ledger(user_id, created_at desc);

create table if not exists public.photo_redownload_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  photo_id uuid not null references public.photos(id) on delete cascade,
  coins_paid integer not null check (coins_paid > 0),
  unlocked_at timestamptz not null default now(),
  unique(user_id, photo_id)
);

create or replace function public.award_studio_session_coins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reward integer;
  next_balance integer;
  inserted_count integer;
begin
  if new.brand <> 'studio' or new.status <> 'ready'
     or old.status = 'ready' then
    return new;
  end if;

  select coins_per_completed_session into reward
  from public.studio_loyalty_settings where id = true;
  reward := coalesce(reward, 0);
  if reward <= 0 then return new; end if;

  insert into public.coin_wallets(user_id, balance)
  values (new.client_id, 0)
  on conflict (user_id) do nothing;

  select balance into next_balance
  from public.coin_wallets where user_id = new.client_id
  for update;

  insert into public.coin_ledger(user_id, booking_id, entry_type, amount, balance_after, note)
  values (new.client_id, new.id, 'session_reward', reward, next_balance + reward,
          'Reward for completed photography session')
  on conflict do nothing;

  get diagnostics inserted_count = row_count;
  if inserted_count = 1 then
    update public.coin_wallets
      set balance = balance + reward, updated_at = now()
      where user_id = new.client_id;
  end if;
  return new;
end;
$$;
revoke all on function public.award_studio_session_coins() from public, anon, authenticated;
drop trigger if exists bookings_award_studio_coins on public.bookings;
create trigger bookings_award_studio_coins
after update of status on public.bookings
for each row execute function public.award_studio_session_coins();

create or replace function public.redeem_coins_for_photo(p_photo_id uuid)
returns table(already_unlocked boolean, coins_charged integer, wallet_balance integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  owner_id uuid;
  delivered timestamptz;
  cost integer;
  current_balance integer;
  new_balance integer;
begin
  if actor is null then raise exception 'Authentication required'; end if;

  select g.client_id, g.delivered_at into owner_id, delivered
  from public.photos p
  join public.galleries g on g.id = p.gallery_id
  where p.id = p_photo_id;

  if owner_id is null or owner_id <> actor or delivered is null then
    raise exception 'Delivered photo not found for this account';
  end if;

  if exists(select 1 from public.photo_redownload_unlocks u
            where u.user_id = actor and u.photo_id = p_photo_id) then
    select w.balance into current_balance from public.coin_wallets w where w.user_id = actor;
    return query select true, 0, coalesce(current_balance, 0);
    return;
  end if;

  select coins_per_photo_redownload into cost
  from public.studio_loyalty_settings where id = true;
  cost := coalesce(cost, 10);

  insert into public.coin_wallets(user_id, balance) values (actor, 0)
  on conflict (user_id) do nothing;

  select balance into current_balance
  from public.coin_wallets where user_id = actor for update;

  if current_balance < cost then raise exception 'Not enough Dignified Coins'; end if;
  new_balance := current_balance - cost;

  insert into public.photo_redownload_unlocks(user_id, photo_id, coins_paid)
  values (actor, p_photo_id, cost)
  on conflict (user_id, photo_id) do nothing;

  if not found then
    return query select true, 0, current_balance;
    return;
  end if;

  update public.coin_wallets set balance = new_balance, updated_at = now()
  where user_id = actor;

  insert into public.coin_ledger(user_id, photo_id, entry_type, amount, balance_after, note)
  values (actor, p_photo_id, 'photo_redownload', -cost, new_balance, 'Photo re-download unlock');

  return query select false, cost, new_balance;
end;
$$;
revoke all on function public.redeem_coins_for_photo(uuid) from public, anon;
grant execute on function public.redeem_coins_for_photo(uuid) to authenticated;

create table if not exists public.archive_retrieval_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  booking_id uuid references public.bookings(id) on delete set null,
  description text not null check (length(btrim(description)) between 10 and 1200),
  status text not null default 'pending_review'
    check (status in ('pending_review','quoted','paid','retrieving','ready','unavailable','closed')),
  quoted_amount_kobo bigint check (quoted_amount_kobo is null or quoted_amount_kobo > 0),
  staff_note text,
  payment_order_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists archive_requests_user_created_idx
  on public.archive_retrieval_requests(user_id, created_at desc);

create table if not exists public.storage_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 80),
  description text,
  price_kobo bigint not null check (price_kobo > 0),
  billing_interval_days integer not null check (billing_interval_days > 0),
  storage_limit_bytes bigint not null check (storage_limit_bytes > 0),
  retention_days integer not null check (retention_days > 0),
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.commerce_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  order_type text not null check (order_type in ('archive_retrieval','storage_subscription')),
  archive_request_id uuid references public.archive_retrieval_requests(id),
  storage_plan_id uuid references public.storage_plans(id),
  amount_kobo bigint not null check (amount_kobo > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  provider_reference text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (order_type = 'archive_retrieval' and archive_request_id is not null and storage_plan_id is null)
    or
    (order_type = 'storage_subscription' and storage_plan_id is not null and archive_request_id is null)
  )
);
create index if not exists commerce_orders_user_created_idx on public.commerce_orders(user_id, created_at desc);

create table if not exists public.storage_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.storage_plans(id),
  order_id uuid not null unique references public.commerce_orders(id),
  status text not null default 'active' check (status in ('active','expired','cancelled')),
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > started_at)
);
create index if not exists storage_subscriptions_user_end_idx on public.storage_subscriptions(user_id, ends_at desc);

create table if not exists public.cover_templates (
  id uuid primary key default gen_random_uuid(),
  template_key text not null unique,
  category text not null check (category in ('wedding','birthday','newborn')),
  title text not null,
  subtitle text not null,
  background_color text not null,
  accent_color text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.cover_templates(template_key, category, title, subtitle, background_color, accent_color)
values
 ('wedding-classic','wedding','Our Wedding','A day to remember','#17243D','#D7B777'),
 ('birthday-celebration','birthday','Birthday Moments','A year more beautiful','#7B344B','#F2C5A5'),
 ('newborn-welcome','newborn','Hello, Little One','Our newest blessing','#E9E1D5','#9B8064')
on conflict (template_key) do nothing;

alter table public.studio_loyalty_settings enable row level security;
alter table public.coin_wallets enable row level security;
alter table public.coin_ledger enable row level security;
alter table public.photo_redownload_unlocks enable row level security;
alter table public.archive_retrieval_requests enable row level security;
alter table public.storage_plans enable row level security;
alter table public.commerce_orders enable row level security;
alter table public.storage_subscriptions enable row level security;
alter table public.cover_templates enable row level security;

create policy loyalty_settings_read_authenticated on public.studio_loyalty_settings
for select to authenticated using (true);
create policy coin_wallets_read_own on public.coin_wallets
for select to authenticated using ((select auth.uid()) = user_id);
create policy coin_ledger_read_own on public.coin_ledger
for select to authenticated using ((select auth.uid()) = user_id);
create policy redownload_unlocks_read_own on public.photo_redownload_unlocks
for select to authenticated using ((select auth.uid()) = user_id);
create policy archive_requests_read_own on public.archive_retrieval_requests
for select to authenticated using ((select auth.uid()) = user_id);
create policy archive_requests_create_own on public.archive_retrieval_requests
for insert to authenticated with check (
  (select auth.uid()) = user_id and status = 'pending_review'
  and quoted_amount_kobo is null and staff_note is null and payment_order_id is null
);
create policy archive_requests_staff_read on public.archive_retrieval_requests
for select to authenticated using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager','support_agent')
));
create policy archive_requests_staff_update on public.archive_retrieval_requests
for update to authenticated using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager','support_agent')
)) with check (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager','support_agent')
));
create policy storage_plans_read_active on public.storage_plans
for select to authenticated using (is_active);
create policy commerce_orders_read_own on public.commerce_orders
for select to authenticated using ((select auth.uid()) = user_id);
create policy storage_subscriptions_read_own on public.storage_subscriptions
for select to authenticated using ((select auth.uid()) = user_id);
create policy cover_templates_read_active on public.cover_templates
for select to authenticated using (is_active);

grant select on public.studio_loyalty_settings, public.coin_wallets, public.coin_ledger,
  public.photo_redownload_unlocks, public.archive_retrieval_requests, public.storage_plans,
  public.commerce_orders, public.storage_subscriptions, public.cover_templates to authenticated;
grant insert on public.archive_retrieval_requests to authenticated;
