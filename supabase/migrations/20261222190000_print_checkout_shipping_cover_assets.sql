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

create or replace function public.guard_studio_print_order_fulfilment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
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
as $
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
$;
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
