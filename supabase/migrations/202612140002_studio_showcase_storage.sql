-- Secure storage for the admin-curated public studio portfolio.
-- This bucket is separate from private client delivery galleries.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'studio-showcase',
  'studio-showcase',
  false,
  15728640,
  array['image/jpeg','image/png','image/webp','image/avif']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Only published portfolio objects can be read by the public.
create policy studio_showcase_published_object_read
on storage.objects for select
to anon, authenticated
using (
  bucket_id = 'studio-showcase'
  and exists (
    select 1
    from public.studio_showcase_items item
    where item.storage_path = name
      and item.is_published = true
  )
);

-- Studio owners/managers can upload, replace and remove curated showcase assets.
create policy studio_showcase_staff_insert
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'studio-showcase'
  and exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager')
  )
);

create policy studio_showcase_staff_update
on storage.objects for update
to authenticated
using (
  bucket_id = 'studio-showcase'
  and exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager')
  )
)
with check (
  bucket_id = 'studio-showcase'
  and exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager')
  )
);

create policy studio_showcase_staff_delete
on storage.objects for delete
to authenticated
using (
  bucket_id = 'studio-showcase'
  and exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager')
  )
);

-- Keep audit timestamps and publication timestamps consistent for all writers.
create or replace function public.set_studio_showcase_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    if new.is_published then
      new.published_at := coalesce(new.published_at, now());
    else
      new.published_at := null;
    end if;
  elsif new.is_published and not old.is_published then
    new.published_at := now();
  elsif not new.is_published then
    new.published_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists studio_showcase_set_timestamps
on public.studio_showcase_items;

create trigger studio_showcase_set_timestamps
before insert or update on public.studio_showcase_items
for each row execute function public.set_studio_showcase_timestamps();

