-- Premium Dignified Media public feed and client-submission moderation.
-- Ensure every authenticated customer has the profile row referenced by feed and booking records.
create or replace function public.handle_new_profile()
returns trigger language plpgsql security definer set search_path = public
as $profile$
begin
  insert into public.profiles(id,display_name)
  values(new.id,coalesce(new.raw_user_meta_data->>'display_name',new.raw_user_meta_data->>'full_name'))
  on conflict(id) do update set display_name=coalesce(public.profiles.display_name,excluded.display_name);
  return new;
end;
$profile$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users
for each row execute procedure public.handle_new_profile();
insert into public.profiles(id,display_name)
select id,coalesce(raw_user_meta_data->>'display_name',raw_user_meta_data->>'full_name')
from auth.users on conflict(id) do nothing;


-- Apply to the designated TEST Supabase project first; do not deploy to production without approval.

create table if not exists public.feed_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.feed_categories(slug,name,sort_order) values
 ('portraits','Portraits',1),('weddings','Weddings',2),('birthdays','Birthdays',3),
 ('events','Events',4),('maternity','Maternity',5),('newborn','Newborn',6),('studio','Studio',7)
on conflict (slug) do nothing;

create table if not exists public.feed_posts (
  id uuid primary key default gen_random_uuid(),
  brand public.business_brand not null default 'studio',
  created_by uuid not null references public.profiles(id),
  source text not null check (source in ('admin','client')),
  post_type text not null default 'photography' check (post_type in ('photography','collection','video','announcement','promotion','testimonial','tip')),
  title text,
  caption text,
  category_id uuid references public.feed_categories(id),
  status text not null default 'draft' check (status in ('draft','pending_review','scheduled','published','rejected','archived','removed')),
  is_featured boolean not null default false,
  allow_likes boolean not null default true,
  allow_comments boolean not null default false,
  allow_saves boolean not null default true,
  booking_service_id uuid references public.session_categories(id),
  published_at timestamptz,
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint feed_client_posts_require_review check (source <> 'client' or status in ('pending_review','published','rejected','archived','removed'))
);

create table if not exists public.feed_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  storage_path text not null,
  alt_text text not null default '',
  media_type text not null default 'image' check (media_type in ('image','video')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique(post_id,storage_path)
);

create table if not exists public.feed_submissions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null unique references public.feed_posts(id) on delete cascade,
  submitted_by uuid not null references public.profiles(id),
  consent_public boolean not null default false,
  consent_confirmed_at timestamptz,
  moderation_note text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint feed_submission_consent_required check (consent_public = true and consent_confirmed_at is not null)
);

create table if not exists public.feed_likes (
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(post_id,user_id)
);

create table if not exists public.feed_saves (
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(post_id,user_id)
);

create table if not exists public.feed_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id),
  reason text not null,
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now(),
  unique(post_id,reporter_id)
);

create index if not exists feed_posts_public_order_idx on public.feed_posts(brand,status,is_featured desc,published_at desc);
create index if not exists feed_posts_category_idx on public.feed_posts(category_id,published_at desc);
create index if not exists feed_media_post_order_idx on public.feed_media(post_id,sort_order);
create index if not exists feed_submissions_queue_idx on public.feed_submissions(reviewed_at,created_at desc);

alter table public.feed_categories enable row level security;
alter table public.feed_posts enable row level security;
alter table public.feed_media enable row level security;
alter table public.feed_submissions enable row level security;
alter table public.feed_likes enable row level security;
alter table public.feed_saves enable row level security;
alter table public.feed_reports enable row level security;

create or replace function public.is_studio_feed_moderator()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.staff_memberships sm
    where sm.user_id = auth.uid()
      and sm.brand = 'studio'
      and sm.role in ('owner','manager')
  );
$$;
revoke all on function public.is_studio_feed_moderator() from public;
grant execute on function public.is_studio_feed_moderator() to authenticated;

create policy feed_categories_public_read on public.feed_categories for select to anon,authenticated using(is_active);
create policy feed_posts_public_read on public.feed_posts for select to anon,authenticated
  using(brand='studio' and status='published' and (published_at is null or published_at <= now()));
create policy feed_posts_owner_read on public.feed_posts for select to authenticated
  using(created_by=auth.uid() or public.is_studio_feed_moderator());
create policy feed_posts_client_submit on public.feed_posts for insert to authenticated
  with check(brand='studio' and source='client' and created_by=auth.uid() and status='pending_review' and not is_featured and post_type='photography' and booking_service_id is null);
create policy feed_posts_staff_insert on public.feed_posts for insert to authenticated
  with check(brand='studio' and source='admin' and created_by=auth.uid() and public.is_studio_feed_moderator());
create policy feed_posts_staff_update on public.feed_posts for update to authenticated
  using(public.is_studio_feed_moderator()) with check(public.is_studio_feed_moderator());
create policy feed_posts_staff_delete on public.feed_posts for delete to authenticated
  using(public.is_studio_feed_moderator());
create policy feed_posts_client_delete_pending on public.feed_posts for delete to authenticated
  using(created_by=auth.uid() and source='client' and status='pending_review');

create policy feed_media_public_read on public.feed_media for select to anon,authenticated
  using(exists(select 1 from public.feed_posts p where p.id=post_id and p.brand='studio' and p.status='published'));
create policy feed_media_owner_or_staff_read on public.feed_media for select to authenticated
  using(exists(select 1 from public.feed_posts p where p.id=post_id and (p.created_by=auth.uid() or public.is_studio_feed_moderator())));
create policy feed_media_client_add on public.feed_media for insert to authenticated
  with check(exists(select 1 from public.feed_posts p where p.id=post_id and p.created_by=auth.uid() and p.source='client' and p.status='pending_review') and storage_path like auth.uid()::text || '/%');
create policy feed_media_client_delete_pending on public.feed_media for delete to authenticated
  using(exists(select 1 from public.feed_posts p where p.id=post_id and p.created_by=auth.uid() and p.source='client' and p.status='pending_review'));
create policy feed_media_staff_manage on public.feed_media for all to authenticated
  using(public.is_studio_feed_moderator()) with check(public.is_studio_feed_moderator());

create policy feed_submissions_owner_read on public.feed_submissions for select to authenticated
  using(submitted_by=auth.uid() or public.is_studio_feed_moderator());
create policy feed_submissions_client_create on public.feed_submissions for insert to authenticated
  with check(submitted_by=auth.uid() and consent_public=true and consent_confirmed_at is not null
    and exists(select 1 from public.feed_posts p where p.id=post_id and p.created_by=auth.uid() and p.source='client' and p.status='pending_review'));
create policy feed_submissions_staff_update on public.feed_submissions for update to authenticated
  using(public.is_studio_feed_moderator()) with check(public.is_studio_feed_moderator());

create policy feed_likes_read on public.feed_likes for select to authenticated using(user_id=auth.uid());
create policy feed_likes_add on public.feed_likes for insert to authenticated
  with check(user_id=auth.uid() and exists(select 1 from public.feed_posts p where p.id=post_id and p.status='published' and p.allow_likes));
create policy feed_likes_remove on public.feed_likes for delete to authenticated using(user_id=auth.uid());

create policy feed_saves_read on public.feed_saves for select to authenticated using(user_id=auth.uid());
create policy feed_saves_add on public.feed_saves for insert to authenticated
  with check(user_id=auth.uid() and exists(select 1 from public.feed_posts p where p.id=post_id and p.status='published' and p.allow_saves));
create policy feed_saves_remove on public.feed_saves for delete to authenticated using(user_id=auth.uid());

create policy feed_reports_create on public.feed_reports for insert to authenticated with check(reporter_id=auth.uid());
create policy feed_reports_owner_read on public.feed_reports for select to authenticated using(reporter_id=auth.uid() or public.is_studio_feed_moderator());
create policy feed_reports_staff_update on public.feed_reports for update to authenticated
  using(public.is_studio_feed_moderator()) with check(public.is_studio_feed_moderator());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('feed-media','feed-media',true,15728640,array['image/jpeg','image/png','image/webp','video/mp4'])
on conflict (id) do update set public=true, file_size_limit=15728640, allowed_mime_types=excluded.allowed_mime_types;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('feed-submissions','feed-submissions',false,15728640,array['image/jpeg','image/png','image/webp','video/mp4'])
on conflict (id) do nothing;

create policy feed_media_storage_public_read on storage.objects for select to anon,authenticated
  using(bucket_id='feed-media');
create policy feed_media_storage_staff_upload on storage.objects for insert to authenticated
  with check(bucket_id='feed-media' and public.is_studio_feed_moderator());
create policy feed_media_storage_staff_update on storage.objects for update to authenticated
  using(bucket_id='feed-media' and public.is_studio_feed_moderator())
  with check(bucket_id='feed-media' and public.is_studio_feed_moderator());
create policy feed_media_storage_staff_delete on storage.objects for delete to authenticated
  using(bucket_id='feed-media' and public.is_studio_feed_moderator());

create policy feed_submission_storage_owner_read on storage.objects for select to authenticated
  using(bucket_id='feed-submissions' and (name like auth.uid()::text || '/%' or public.is_studio_feed_moderator()));
create policy feed_submission_storage_owner_upload on storage.objects for insert to authenticated
  with check(bucket_id='feed-submissions' and name like auth.uid()::text || '/%');
create policy feed_submission_storage_owner_delete on storage.objects for delete to authenticated
  using(bucket_id='feed-submissions' and name like auth.uid()::text || '/%');

comment on table public.feed_posts is 'Public Dignified Media editorial feed; client-originated posts remain pending review until staff approval.';
comment on table public.feed_submissions is 'Client consent and moderation audit for user-submitted feed content.';
