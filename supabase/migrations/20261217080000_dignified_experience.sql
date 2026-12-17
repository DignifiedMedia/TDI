-- Dignified Media v1.2 customer journey: preparation, selections, bookings and print requests.
-- Additive migration. Apply to a staging Supabase project first; production is not changed by this PR.

create table if not exists public.studio_preparations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  checklist jsonb not null default '{"outfits":false,"inspiration":false,"shotList":false,"location":false,"timing":false}'::jsonb,
  style_notes text not null default '',
  updated_at timestamptz not null default now(),
  unique (booking_id, user_id)
);

create table if not exists public.gallery_photo_selections (
  id uuid primary key default gen_random_uuid(),
  gallery_id uuid not null references public.galleries(id) on delete cascade,
  photo_id uuid not null references public.photos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  selection_type text not null check (selection_type in ('favorite','print')),
  created_at timestamptz not null default now(),
  unique (user_id, photo_id, selection_type)
);

create table if not exists public.studio_print_products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 100),
  description text,
  price_kobo bigint not null check (price_kobo > 0),
  max_photos integer not null default 10 check (max_photos between 1 and 100),
  fulfillment_days integer not null default 14 check (fulfillment_days between 1 and 180),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.studio_print_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  gallery_id uuid not null references public.galleries(id) on delete restrict,
  status text not null default 'submitted' check (status in ('submitted','quoted','awaiting_payment','paid','in_production','ready_for_collection','dispatched','delivered','cancelled')),
  total_kobo bigint not null check (total_kobo > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  delivery_method text not null default 'collection' check (delivery_method in ('collection','delivery')),
  delivery_address text,
  customer_note text,
  staff_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (delivery_method <> 'delivery' or length(btrim(coalesce(delivery_address,''))) >= 8)
);

create table if not exists public.studio_print_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.studio_print_orders(id) on delete cascade,
  product_id uuid not null references public.studio_print_products(id),
  photo_id uuid not null references public.photos(id),
  quantity integer not null default 1 check (quantity between 1 and 20),
  unit_price_kobo bigint not null check (unit_price_kobo > 0),
  created_at timestamptz not null default now()
);

create index if not exists studio_preparations_user_idx on public.studio_preparations(user_id,updated_at desc);
create index if not exists gallery_photo_selections_gallery_idx on public.gallery_photo_selections(gallery_id,user_id);
create index if not exists studio_print_orders_user_idx on public.studio_print_orders(user_id,created_at desc);
create index if not exists studio_print_orders_status_idx on public.studio_print_orders(status,created_at desc);

create or replace function public.is_studio_operations_staff()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid() and sm.brand = 'studio'
      and sm.role in ('owner','manager','photographer','editor','support_agent')
  );
$$;
revoke all on function public.is_studio_operations_staff() from public;
grant execute on function public.is_studio_operations_staff() to authenticated;

alter table public.studio_preparations enable row level security;
alter table public.gallery_photo_selections enable row level security;
alter table public.studio_print_products enable row level security;
alter table public.studio_print_orders enable row level security;
alter table public.studio_print_order_items enable row level security;

create policy studio_preparations_owner_read on public.studio_preparations for select to authenticated
  using (user_id = auth.uid());
create policy studio_preparations_owner_insert on public.studio_preparations for insert to authenticated
  with check (user_id = auth.uid() and exists (
    select 1 from public.bookings b where b.id = booking_id and b.client_id = auth.uid() and b.brand = 'studio'
  ));
create policy studio_preparations_owner_update on public.studio_preparations for update to authenticated
  using (user_id = auth.uid() and exists (
    select 1 from public.bookings b where b.id = booking_id and b.client_id = auth.uid() and b.brand = 'studio'
  ))
  with check (user_id = auth.uid() and exists (
    select 1 from public.bookings b where b.id = booking_id and b.client_id = auth.uid() and b.brand = 'studio'
  ));

create policy gallery_photo_selections_owner_read on public.gallery_photo_selections for select to authenticated
  using (user_id = auth.uid() and exists (
    select 1 from public.galleries g where g.id = gallery_id and g.client_id = auth.uid()
  ));
create policy gallery_photo_selections_owner_insert on public.gallery_photo_selections for insert to authenticated
  with check (user_id = auth.uid() and exists (
    select 1 from public.galleries g join public.photos p on p.gallery_id = g.id
    where g.id = gallery_id and p.id = photo_id and g.client_id = auth.uid() and g.delivered_at is not null
  ));
create policy gallery_photo_selections_owner_delete on public.gallery_photo_selections for delete to authenticated
  using (user_id = auth.uid() and exists (
    select 1 from public.galleries g where g.id = gallery_id and g.client_id = auth.uid()
  ));
create policy gallery_photo_selections_owner_update on public.gallery_photo_selections for update to authenticated
  using (user_id = auth.uid() and exists (
    select 1 from public.galleries g where g.id = gallery_id and g.client_id = auth.uid()
  ))
  with check (user_id = auth.uid() and exists (
    select 1 from public.galleries g join public.photos p on p.gallery_id = g.id
    where g.id = gallery_id and p.id = photo_id and g.client_id = auth.uid() and g.delivered_at is not null
  ));

create policy studio_print_products_active_read on public.studio_print_products for select to authenticated
  using (is_active or exists (
    select 1 from public.staff_memberships sm where sm.user_id = auth.uid()
      and sm.brand = 'studio' and sm.role in ('owner','manager')
  ));
create policy studio_print_products_staff_manage on public.studio_print_products for all to authenticated
  using (exists (
    select 1 from public.staff_memberships sm where sm.user_id = auth.uid()
      and sm.brand = 'studio' and sm.role in ('owner','manager')
  ))
  with check (exists (
    select 1 from public.staff_memberships sm where sm.user_id = auth.uid()
      and sm.brand = 'studio' and sm.role in ('owner','manager')
  ));

create policy studio_print_orders_owner_read on public.studio_print_orders for select to authenticated
  using (user_id = auth.uid());
create policy studio_print_orders_staff_read on public.studio_print_orders for select to authenticated
  using (public.is_studio_operations_staff());
create policy studio_print_orders_staff_update on public.studio_print_orders for update to authenticated
  using (public.is_studio_operations_staff()) with check (public.is_studio_operations_staff());
create policy studio_print_items_owner_read on public.studio_print_order_items for select to authenticated
  using (exists(select 1 from public.studio_print_orders o where o.id = order_id and o.user_id = auth.uid()));
create policy studio_print_items_staff_read on public.studio_print_order_items for select to authenticated
  using (public.is_studio_operations_staff());

grant select, insert, update on public.studio_preparations to authenticated;
grant select, insert, update, delete on public.studio_print_products to authenticated;
grant select, update on public.archive_retrieval_requests to authenticated;
grant select, insert, update, delete on public.session_categories to authenticated;
grant select, insert, update, delete on public.gallery_photo_selections to authenticated;
grant select on public.studio_print_products, public.studio_print_orders, public.studio_print_order_items to authenticated;
grant update on public.studio_print_orders to authenticated;

-- Booking cost and duration always come from the staff-controlled package row.
create or replace function public.request_studio_booking(
  p_category_id uuid,
  p_starts_at timestamptz,
  p_notes text default null
)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  actor uuid := auth.uid();
  category public.session_categories%rowtype;
  booking_id uuid;
  ends_at timestamptz;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if p_starts_at is null or p_starts_at <= now() then raise exception 'Choose a future date and time'; end if;
  if p_notes is not null and char_length(p_notes) > 1200 then raise exception 'Booking notes are too long'; end if;

  select * into category from public.session_categories
  where id = p_category_id and brand = 'studio' and is_active = true;
  if not found then raise exception 'This studio package is not available'; end if;

  ends_at := p_starts_at + make_interval(mins => category.duration_minutes);
  if exists (
    select 1 from public.bookings b
    where b.client_id = actor and b.brand = 'studio'
      and b.status in ('requested','confirmed','shot','editing')
      and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(p_starts_at,ends_at,'[)')
  ) then raise exception 'You already have a booking request at this time'; end if;

  insert into public.bookings(client_id,brand,category_id,starts_at,ends_at,status,total_kobo,deposit_due_kobo,notes)
  values(actor,'studio',category.id,p_starts_at,ends_at,'requested',category.price_kobo,category.deposit_kobo,nullif(btrim(p_notes),''))
  returning id into booking_id;
  return booking_id;
end;
$$;
drop policy if exists bookings_create_own on public.bookings;
revoke insert on public.bookings from authenticated;
revoke all on function public.request_studio_booking(uuid,timestamptz,text) from public;
grant execute on function public.request_studio_booking(uuid,timestamptz,text) to authenticated;

-- A print request is not a paid order. Pricing is calculated from active products on the server.
create or replace function public.create_studio_print_order(
  p_gallery_id uuid,
  p_items jsonb,
  p_delivery_method text default 'collection',
  p_delivery_address text default null,
  p_customer_note text default null
)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  actor uuid := auth.uid();
  order_id uuid;
  item jsonb;
  product public.studio_print_products%rowtype;
  photo_id uuid;
  photo_count integer;
  quantity integer;
  total bigint := 0;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if p_delivery_method not in ('collection','delivery') then raise exception 'Invalid delivery method'; end if;
  if p_delivery_method = 'delivery' and length(btrim(coalesce(p_delivery_address,''))) < 8 then
    raise exception 'A valid delivery address is required';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 8 then
    raise exception 'Select one to eight print product lines';
  end if;
  if not exists(select 1 from public.galleries g where g.id = p_gallery_id and g.client_id = actor and g.delivered_at is not null) then
    raise exception 'Delivered gallery not found for this account';
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    select * into product from public.studio_print_products
    where id = (item->>'product_id')::uuid and is_active = true;
    if not found then raise exception 'A selected print product is unavailable'; end if;
    if jsonb_typeof(item->'photo_ids') <> 'array' then raise exception 'Photo selections are invalid'; end if;
    photo_count := jsonb_array_length(item->'photo_ids');
    quantity := greatest(1,least(20,coalesce((item->>'quantity')::integer,1)));
    if photo_count < 1 or photo_count > product.max_photos then raise exception 'Selected photo count is outside the product limit'; end if;
    for photo_id in select value::uuid from jsonb_array_elements_text(item->'photo_ids')
    loop
      if not exists(select 1 from public.photos p where p.id = photo_id and p.gallery_id = p_gallery_id) then
        raise exception 'A selected photo does not belong to this gallery';
      end if;
    end loop;
    total := total + product.price_kobo * quantity;
  end loop;

  if total <= 0 then raise exception 'Invalid print order total'; end if;
  insert into public.studio_print_orders(user_id,gallery_id,total_kobo,delivery_method,delivery_address,customer_note)
  values(actor,p_gallery_id,total,p_delivery_method,nullif(btrim(p_delivery_address),''),nullif(btrim(p_customer_note),'' ))
  returning id into order_id;

  for item in select value from jsonb_array_elements(p_items)
  loop
    select * into product from public.studio_print_products where id = (item->>'product_id')::uuid;
    quantity := greatest(1,least(20,coalesce((item->>'quantity')::integer,1)));
    for photo_id in select value::uuid from jsonb_array_elements_text(item->'photo_ids')
    loop
      insert into public.studio_print_order_items(order_id,product_id,photo_id,quantity,unit_price_kobo)
      values(order_id,product.id,photo_id,quantity,product.price_kobo);
    end loop;
  end loop;
  return order_id;
end;
$$;
revoke all on function public.create_studio_print_order(uuid,jsonb,text,text,text) from public;
grant execute on function public.create_studio_print_order(uuid,jsonb,text,text,text) to authenticated;

-- Staff-only workflow updates; customers retain read-only views of their own records.
create policy bookings_staff_read on public.bookings for select to authenticated
  using (public.is_studio_operations_staff() and brand = 'studio');
create policy bookings_staff_update on public.bookings for update to authenticated
  using (public.is_studio_operations_staff() and brand = 'studio')
  with check (public.is_studio_operations_staff() and brand = 'studio');
create policy session_categories_staff_manage on public.session_categories for all to authenticated
  using (exists (
    select 1 from public.staff_memberships sm where sm.user_id = auth.uid()
      and sm.brand = 'studio' and sm.role in ('owner','manager')
  ))
  with check (exists (
    select 1 from public.staff_memberships sm where sm.user_id = auth.uid()
      and sm.brand = 'studio' and sm.role in ('owner','manager')
  ));

create policy conversations_staff_read on public.conversations for select to authenticated
  using (public.is_studio_operations_staff() and brand = 'studio');
create or replace function public.request_studio_human_handoff(p_conversation_id uuid)
returns boolean language plpgsql security definer set search_path = public
as $
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  update public.conversations
    set human_handoff = true
    where id = p_conversation_id and client_id = auth.uid() and brand = 'studio';
  return found;
end;
$;
revoke all on function public.request_studio_human_handoff(uuid) from public;
grant execute on function public.request_studio_human_handoff(uuid) to authenticated;
create policy conversations_staff_update on public.conversations for update to authenticated
  using (public.is_studio_operations_staff() and brand = 'studio')
  with check (public.is_studio_operations_staff() and brand = 'studio');
create policy messages_staff_read on public.messages for select to authenticated
  using (exists(select 1 from public.conversations c where c.id = conversation_id and c.brand = 'studio' and public.is_studio_operations_staff()));
create policy messages_staff_create on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and exists (
    select 1 from public.conversations c where c.id = conversation_id and c.brand = 'studio' and public.is_studio_operations_staff()
  ));

grant select, update on public.bookings to authenticated;
grant select, insert, update on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;

comment on table public.studio_preparations is 'Client-owned shoot preparation checklist and styling notes, scoped to an owned Dignified Media booking.';
comment on table public.gallery_photo_selections is 'Private client favourites and print selections from delivered studio galleries.';
comment on table public.studio_print_orders is 'Server-priced print requests. Payment is not captured until a separate verified checkout flow is connected.';
