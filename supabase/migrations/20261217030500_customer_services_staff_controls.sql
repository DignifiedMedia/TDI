-- Staff controls for customer-service catalogue and loyalty settings.
alter table public.archive_retrieval_requests
  add constraint archive_requests_payment_order_fkey
  foreign key (payment_order_id) references public.commerce_orders(id)
  on delete set null;

create policy loyalty_settings_staff_update on public.studio_loyalty_settings
for update to authenticated
using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
))
with check (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
));
grant update on public.studio_loyalty_settings to authenticated;

create policy storage_plans_staff_read on public.storage_plans
for select to authenticated using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
));
create policy storage_plans_staff_insert on public.storage_plans
for insert to authenticated with check (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
));
create policy storage_plans_staff_update on public.storage_plans
for update to authenticated using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
))
with check (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
));
create policy storage_plans_staff_delete on public.storage_plans
for delete to authenticated using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
));
grant insert, update, delete on public.storage_plans to authenticated;

create policy cover_templates_staff_read on public.cover_templates
for select to authenticated using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
));
create policy cover_templates_staff_insert on public.cover_templates
for insert to authenticated with check (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
));
create policy cover_templates_staff_update on public.cover_templates
for update to authenticated using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
))
with check (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
));
create policy cover_templates_staff_delete on public.cover_templates
for delete to authenticated using (exists (
  select 1 from public.staff_memberships sm
  where sm.user_id = (select auth.uid()) and sm.brand = 'studio'
    and sm.role in ('owner','manager')
));
grant insert, update, delete on public.cover_templates to authenticated;
