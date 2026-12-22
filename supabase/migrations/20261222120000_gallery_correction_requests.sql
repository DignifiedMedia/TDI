-- Batch 3: private-gallery correction requests with owner-scoped access.
create table if not exists public.gallery_correction_requests (
  id uuid primary key default gen_random_uuid(),
  gallery_id uuid not null references public.galleries(id) on delete cascade,
  photo_id uuid not null references public.photos(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  request_type text not null check (request_type in ('retouch','crop','colour','remove_object','other')),
  instructions text not null check (char_length(btrim(instructions)) between 10 and 1200),
  status text not null default 'submitted' check (status in ('submitted','in_review','needs_clarification','approved','in_progress','completed','declined')),
  staff_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists gallery_correction_requests_client_idx
  on public.gallery_correction_requests(client_id, created_at desc);
create index if not exists gallery_correction_requests_status_idx
  on public.gallery_correction_requests(status, created_at desc);
alter table public.gallery_correction_requests enable row level security;
create policy gallery_correction_requests_client_read on public.gallery_correction_requests
  for select to authenticated using (client_id = auth.uid());
create policy gallery_correction_requests_staff_read on public.gallery_correction_requests
  for select to authenticated using (public.is_studio_operations_staff());
grant select on public.gallery_correction_requests to authenticated;

create or replace function public.request_gallery_correction(
  p_gallery_id uuid,
  p_photo_id uuid,
  p_request_type text,
  p_instructions text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  request_id uuid;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if p_request_type not in ('retouch','crop','colour','remove_object','other') then
    raise exception 'Choose a valid correction type';
  end if;
  if p_instructions is null or char_length(btrim(p_instructions)) not between 10 and 1200 then
    raise exception 'Correction instructions must be between 10 and 1200 characters';
  end if;
  if not exists (
    select 1 from public.galleries g join public.photos p on p.gallery_id = g.id
    where g.id = p_gallery_id and p.id = p_photo_id
      and g.client_id = actor and g.delivered_at is not null
  ) then raise exception 'Delivered photograph not found in your gallery'; end if;

  insert into public.gallery_correction_requests(gallery_id,photo_id,client_id,request_type,instructions)
  values(p_gallery_id,p_photo_id,actor,p_request_type,btrim(p_instructions))
  returning id into request_id;
  return request_id;
end;
$$;
revoke all on function public.request_gallery_correction(uuid,uuid,text,text) from public;
grant execute on function public.request_gallery_correction(uuid,uuid,text,text) to authenticated;

create policy gallery_correction_requests_staff_update on public.gallery_correction_requests
  for update to authenticated using (public.is_studio_operations_staff())
  with check (public.is_studio_operations_staff());
grant update on public.gallery_correction_requests to authenticated;
