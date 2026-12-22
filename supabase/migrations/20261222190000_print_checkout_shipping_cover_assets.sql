-- Batch 8: paid print checkout, manual courier tracking and private downloadable cover artwork.

-- Extend the existing commerce ledger without changing archive or storage purchase semantics.
alter table public.commerce_orders
  add column if not exists print_order_id uuid references public.studio_print_orders(id) on delete restrict,
  add column if not exists authorization_url text,
  add column if not exists checkout_claimed_at timestamptz;

alter table public.commerce_orders
  drop constraint if exists commerce_orders_order_type_check;
alter table public.commerce_orders
  add constraint commerce_orders_order_type_check
  check (order_type in ('archive_retrieval','storage_subscription','studio_print_order'));

alter table public.commerce_orders
  drop constraint if exists commerce_orders_check;
alter table public.commerce_orders
  drop constraint if exists commerce_orders_reference_check;
alter table public.commerce_orders
  add constraint commerce_orders_reference_check check (
    (order_type = 'archive_retrieval' and archive_request_id is not null and storage_plan_id is null and print_order_id is null)
    or
    (order_type = 'storage_subscription' and storage_plan_id is not null and archive_request_id is null and print_order_id is null)
    or
    (order_type = 'studio_print_order' and print_order_id is not null and archive_request_id is null and storage_plan_id is null)
  );

create unique index if not exists commerce_orders_print_active_unique
  on public.commerce_orders(print_order_id)
  where order_type = 'studio_print_order' and status in ('pending','paid');

alter table public.studio_print_orders
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists payment_order_id uuid references public.commerce_orders(id) on delete set null,
  add column if not exists paid_at timestamptz,
  add column if not exists shipping_carrier text,
  add column if not exists tracking_url text,
  add column if not exists estimated_delivery_at timestamptz,
  add column if not exists dispatched_at timestamptz;

alter table public.studio_print_orders
  drop constraint if exists studio_print_orders_payment_status_check;
alter table public.studio_print_orders
  add constraint studio_print_orders_payment_status_check
  check (payment_status in ('unpaid','pending','paid','failed'));

alter table public.studio_print_orders
  drop constraint if exists studio_print_orders_shipping_carrier_length;
alter table public.studio_print_orders
  add constraint studio_print_orders_shipping_carrier_length
  check (shipping_carrier is null or char_length(btrim(shipping_carrier)) between 2 and 100);

alter table public.studio_print_orders
  drop constraint if exists studio_print_orders_tracking_url_valid;
alter table public.studio_print_orders
  add constraint studio_print_orders_tracking_url_valid
  check (tracking_url is null or (char_length(tracking_url) <= 1024 and tracking_url ~ '^https?://'));

create index if not exists studio_print_orders_payment_status_idx
  on public.studio_print_orders(payment_status,created_at desc);

-- Staff may manage workflow/tracking fields but cannot promote an unpaid order
-- by writing payment_status, payment_order_id, paid_at or payable totals.
revoke update on public.studio_print_orders from authenticated;
grant update(
  status,tracking_reference,fulfillment_note,fulfilled_at,updated_by,
  shipping_carrier,tracking_url,estimated_delivery_at,dispatched_at,updated_at
) on public.studio_print_orders to authenticated;

create or replace function public.guard_studio_print_order_fulfilment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and (new.payment_status is distinct from old.payment_status
       or new.payment_order_id is distinct from old.payment_order_id
       or new.paid_at is distinct from old.paid_at)
     and coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Print payment records can only be updated by the trusted payment service';
  end if;
  if new.status in ('in_production','ready_for_collection','dispatched','delivered')
     and new.payment_status <> 'paid' then
    raise exception 'Print orders must be paid before production or fulfilment';
  end if;
  if new.status = 'dispatched' and new.dispatched_at is null then
    new.dispatched_at := now();
  end if;
  if new.status = 'delivered' and new.fulfilled_at is null then
    new.fulfilled_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.guard_studio_print_order_fulfilment() from public, anon, authenticated;
drop trigger if exists studio_print_orders_paid_fulfilment_guard on public.studio_print_orders;
create trigger studio_print_orders_paid_fulfilment_guard
before insert or update of status,payment_status on public.studio_print_orders
for each row execute function public.guard_studio_print_order_fulfilment();

-- Serialize payment preparation per print order. A still-valid Paystack checkout is reused;
-- abandoned initialization locks expire after ten minutes, allowing a safe retry.
create or replace function public.prepare_studio_print_payment(
  p_user_id uuid,
  p_print_order_id uuid
)
returns table(
  order_id uuid,
  amount_kobo bigint,
  provider_reference text,
  authorization_url text,
  reused boolean,
  preparation_in_progress boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_print public.studio_print_orders%rowtype;
  v_commerce public.commerce_orders%rowtype;
  v_order_id uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Service role only';
  end if;
  if p_user_id is null or p_print_order_id is null then
    raise exception 'A customer and print order are required';
  end if;

  select * into v_print
  from public.studio_print_orders
  where id = p_print_order_id and user_id = p_user_id
  for update;
  if not found then raise exception 'Print order not found for this customer'; end if;
  if v_print.status = 'cancelled' then raise exception 'This print order has been cancelled'; end if;
  if v_print.payment_status = 'paid' then raise exception 'This print order has already been paid'; end if;

  if v_print.payment_status = 'pending' and v_print.payment_order_id is not null then
    select * into v_commerce from public.commerce_orders
    where id = v_print.payment_order_id and user_id = p_user_id
      and order_type = 'studio_print_order';
    if found and v_commerce.status = 'pending' then
      if v_commerce.provider_reference is not null and v_commerce.authorization_url is not null then
        return query select v_commerce.id,v_commerce.amount_kobo,v_commerce.provider_reference,
          v_commerce.authorization_url,true,false;
        return;
      end if;
      if v_commerce.checkout_claimed_at is not null
         and v_commerce.checkout_claimed_at > now() - interval '10 minutes' then
        return query select v_commerce.id,v_commerce.amount_kobo,v_commerce.provider_reference,
          v_commerce.authorization_url,true,true;
        return;
      end if;
      update public.commerce_orders set status = 'failed'
      where id = v_commerce.id and status = 'pending';
    end if;
  end if;

  insert into public.commerce_orders(
    user_id,order_type,print_order_id,amount_kobo,currency,status,checkout_claimed_at
  ) values (
    p_user_id,'studio_print_order',v_print.id,v_print.total_kobo,'NGN','pending',now()
  ) returning id into v_order_id;

  update public.studio_print_orders
  set payment_status = 'pending', payment_order_id = v_order_id
  where id = v_print.id and user_id = p_user_id;

  return query
  select v_order_id,v_print.total_kobo,null::text,null::text,false,false;
end;
$$;
revoke all on function public.prepare_studio_print_payment(uuid,uuid) from public, anon, authenticated;
grant execute on function public.prepare_studio_print_payment(uuid,uuid) to service_role;

-- A print order can only move into production after a successful server verification.
-- Existing unpaid requests remain submitted and can be paid by the customer.
-- Courier APIs are not assumed; the staff team records provider-issued tracking details.

alter table public.cover_templates
  add column if not exists asset_path text,
  add column if not exists asset_file_name text,
  add column if not exists asset_mime_type text,
  add column if not exists asset_size_bytes bigint,
  add column if not exists asset_updated_at timestamptz;

alter table public.cover_templates
  drop constraint if exists cover_templates_asset_size_check;
alter table public.cover_templates
  add constraint cover_templates_asset_size_check
  check (asset_size_bytes is null or asset_size_bytes between 1 and 26214400);

drop policy if exists cover_templates_staff_read on public.cover_templates;
create policy cover_templates_staff_read on public.cover_templates
for select to authenticated using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager','editor')
));

drop policy if exists cover_templates_staff_update on public.cover_templates;
create policy cover_templates_staff_update on public.cover_templates
for update to authenticated
using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager','editor')
))
with check (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager','editor')
));
revoke update on public.cover_templates from authenticated;
grant update(asset_path,asset_file_name,asset_mime_type,asset_size_bytes,asset_updated_at)
  on public.cover_templates to authenticated;

create or replace function public.set_studio_cover_template_active(
  p_template_id uuid,
  p_is_active boolean
) returns boolean
language plpgsql
security definer
set search_path = ''
as $coverfn$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = actor and sm.brand = 'studio' and sm.role in ('owner','manager')
  ) then
    raise exception 'Only studio owners and managers can publish cover templates';
  end if;
  update public.cover_templates set is_active = p_is_active where id = p_template_id;
  return found;
end;
$coverfn$;
revoke all on function public.set_studio_cover_template_active(uuid,boolean) from public,anon;
grant execute on function public.set_studio_cover_template_active(uuid,boolean) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values (
  'studio-cover-assets','studio-cover-assets',false,26214400,
  array['image/jpeg','image/png','image/webp','application/pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists studio_cover_assets_staff_read on storage.objects;
create policy studio_cover_assets_staff_read on storage.objects
for select to authenticated using (
  bucket_id = 'studio-cover-assets'
  and exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
      and sm.role in ('owner','manager','editor')
  )
);

drop policy if exists studio_cover_assets_customer_read on storage.objects;
create policy studio_cover_assets_customer_read on storage.objects
for select to authenticated using (
  bucket_id = 'studio-cover-assets'
  and exists (
    select 1 from public.cover_templates t
    where t.asset_path = storage.objects.name and t.is_active = true
  )
);

drop policy if exists studio_cover_assets_staff_insert on storage.objects;
create policy studio_cover_assets_staff_insert on storage.objects
for insert to authenticated with check (
  bucket_id = 'studio-cover-assets'
  and exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
      and sm.role in ('owner','manager','editor')
  )
);

drop policy if exists studio_cover_assets_staff_update on storage.objects;
create policy studio_cover_assets_staff_update on storage.objects
for update to authenticated
using (
  bucket_id = 'studio-cover-assets'
  and exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
      and sm.role in ('owner','manager','editor')
  )
)
with check (
  bucket_id = 'studio-cover-assets'
  and exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
      and sm.role in ('owner','manager','editor')
  )
);

drop policy if exists studio_cover_assets_staff_delete on storage.objects;
create policy studio_cover_assets_staff_delete on storage.objects
for delete to authenticated using (
  bucket_id = 'studio-cover-assets'
  and exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
      and sm.role in ('owner','manager','editor')
  )
);


-- Home-delivery pricing is configured by studio managers and snapshotted on each order.
alter table public.studio_print_orders
  add column if not exists delivery_fee_kobo bigint not null default 0;
alter table public.studio_print_orders
  drop constraint if exists studio_print_orders_delivery_fee_check;
alter table public.studio_print_orders
  add constraint studio_print_orders_delivery_fee_check
  check (delivery_fee_kobo >= 0);

create table if not exists public.studio_print_shipping_settings (
  id boolean primary key default true check (id),
  delivery_enabled boolean not null default false,
  delivery_fee_kobo bigint not null default 0 check (delivery_fee_kobo >= 0),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.studio_print_shipping_settings(id,delivery_enabled,delivery_fee_kobo)
values (true,false,0)
on conflict (id) do nothing;
alter table public.studio_print_shipping_settings enable row level security;
drop policy if exists studio_print_shipping_settings_read on public.studio_print_shipping_settings;
create policy studio_print_shipping_settings_read on public.studio_print_shipping_settings
for select to authenticated using (true);
drop policy if exists studio_print_shipping_settings_manager_update on public.studio_print_shipping_settings;
create policy studio_print_shipping_settings_manager_update on public.studio_print_shipping_settings
for update to authenticated
using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio' and sm.role in ('owner','manager')
))
with check (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio' and sm.role in ('owner','manager')
));
grant select,update on public.studio_print_shipping_settings to authenticated;

-- Override the earlier print request RPC so the active, manager-set delivery fee is
-- calculated and stored in the same transaction as the order and its line items.
create or replace function public.create_studio_print_order(
  p_gallery_id uuid,
  p_items jsonb,
  p_delivery_method text default 'collection',
  p_delivery_address text default null,
  p_customer_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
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
  delivery_fee bigint := 0;
  delivery_active boolean := false;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if p_delivery_method not in ('collection','delivery') then raise exception 'Invalid delivery method'; end if;
  if p_delivery_method = 'delivery' then
    if length(btrim(coalesce(p_delivery_address,''))) < 8 then
      raise exception 'A valid delivery address is required';
    end if;
    select s.delivery_fee_kobo,s.delivery_enabled into delivery_fee,delivery_active
    from public.studio_print_shipping_settings s where s.id = true;
    if not found or not delivery_active then
      raise exception 'Home delivery is not currently available';
    end if;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Print product lines must be a JSON array';
  end if;
  if jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 8 then
    raise exception 'Select one to eight print product lines';
  end if;
  if not exists(
    select 1 from public.galleries g
    where g.id = p_gallery_id and g.client_id = actor and g.delivered_at is not null
  ) then
    raise exception 'Delivered gallery not found for this account';
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    select * into product from public.studio_print_products
    where id = (item->>'product_id')::uuid and is_active = true;
    if not found then raise exception 'A selected print product is unavailable'; end if;
    if item->'photo_ids' is null or jsonb_typeof(item->'photo_ids') <> 'array' then raise exception 'Photo selections are invalid'; end if;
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

  total := total + delivery_fee;
  if total <= 0 then raise exception 'Invalid print order total'; end if;
  insert into public.studio_print_orders(
    user_id,gallery_id,total_kobo,delivery_method,delivery_address,customer_note,delivery_fee_kobo
  ) values (
    actor,p_gallery_id,total,p_delivery_method,nullif(btrim(p_delivery_address),''),
    nullif(btrim(p_customer_note),''),delivery_fee
  ) returning id into order_id;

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
