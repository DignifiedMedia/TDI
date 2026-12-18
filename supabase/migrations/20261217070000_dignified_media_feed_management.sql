-- Dignified Media feed: configurable editorial sections, comments, analytics and consent withdrawal.
-- Apply only after review in the intended Supabase project.
alter table public.feed_posts
  add column if not exists visibility text not null default 'public',
  add column if not exists section_id uuid,
  add column if not exists section_order integer not null default 0,
  add column if not exists publish_until timestamptz,
  add column if not exists allow_shares boolean not null default true,
  add column if not exists edited_at timestamptz;

alter table public.feed_posts
  drop constraint if exists feed_posts_visibility_check;
alter table public.feed_posts
  add constraint feed_posts_visibility_check check (visibility in ('public','unlisted'));

alter table public.feed_submissions
  add column if not exists consent_withdrawn_at timestamptz,
  add column if not exists change_request_note text;

alter table public.feed_posts
  drop constraint if exists feed_client_posts_require_review;
alter table public.feed_posts
  add constraint feed_client_posts_require_review check (
    source <> 'client' or status in ('pending_review','changes_requested','published','rejected','archived','removed')
  );
alter table public.feed_posts
  drop constraint if exists feed_posts_status_check;
alter table public.feed_posts
  add constraint feed_posts_status_check check (
    status in ('draft','pending_review','changes_requested','scheduled','published','rejected','archived','removed')
  );

create table if not exists public.feed_sections (
  id uuid primary key default gen_random_uuid(),
  brand public.business_brand not null default 'studio',
  slug text not null,
  title text not null,
  subtitle text,
  layout text not null default 'editorial' check (layout in ('editorial','grid','carousel','video','testimonials','announcements')),
  source_filter text not null default 'all' check (source_filter in ('all','admin','client')),
  category_id uuid references public.feed_categories(id) on delete set null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  unique(brand,slug)
);

alter table public.feed_posts
  add constraint feed_posts_section_fk foreign key(section_id) references public.feed_sections(id) on delete set null;

create table if not exists public.feed_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  status text not null default 'pending' check (status in ('pending','visible','hidden','removed')),
  moderated_by uuid references public.profiles(id),
  moderated_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.feed_analytics (
  id bigint generated always as identity primary key,
  post_id uuid references public.feed_posts(id) on delete set null,
  section_id uuid references public.feed_sections(id) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in ('impression','view','like','save','share','booking_click','comment','report')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

insert into public.feed_sections(brand,slug,title,subtitle,layout,sort_order,is_active) values
 ('studio','featured','Featured collections','The studio edit','editorial',10,true),
 ('studio','latest','Latest photography','Recent work from the studio','grid',20,true),
 ('studio','client-experiences','Client experiences','Stories from our customers','testimonials',30,true),
 ('studio','studio-updates','Studio updates','Behind the lens','announcements',40,true)
on conflict (brand,slug) do nothing;

create index if not exists feed_sections_order_idx on public.feed_sections(brand,is_active,sort_order);
create index if not exists feed_posts_schedule_idx on public.feed_posts(status,scheduled_at) where status='scheduled';
create index if not exists feed_posts_expiry_idx on public.feed_posts(publish_until) where status='published';
create index if not exists feed_comments_post_idx on public.feed_comments(post_id,status,created_at);
create index if not exists feed_analytics_post_event_idx on public.feed_analytics(post_id,event_type,created_at desc);

alter table public.feed_sections enable row level security;
alter table public.feed_comments enable row level security;
alter table public.feed_analytics enable row level security;

create policy feed_categories_staff_manage on public.feed_categories for all to authenticated
  using(public.is_studio_feed_moderator()) with check(public.is_studio_feed_moderator());

create policy feed_sections_public_read on public.feed_sections for select to anon,authenticated
  using(brand='studio' and is_active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()));
create policy feed_sections_staff_manage on public.feed_sections for all to authenticated
  using(public.is_studio_feed_moderator()) with check(public.is_studio_feed_moderator());

create policy feed_comments_public_read on public.feed_comments for select to anon,authenticated
  using(status='visible' and exists(select 1 from public.feed_posts p where p.id=post_id and p.brand='studio' and p.status='published' and p.allow_comments));
create policy feed_comments_customer_add on public.feed_comments for insert to authenticated
  with check(user_id=auth.uid() and status='pending' and exists(
    select 1 from public.feed_posts p where p.id=post_id and p.status='published' and p.allow_comments
  ));
create policy feed_comments_owner_read on public.feed_comments for select to authenticated
  using(user_id=auth.uid() or public.is_studio_feed_moderator());
create policy feed_comments_owner_delete on public.feed_comments for delete to authenticated
  using(user_id=auth.uid() and status in ('pending','visible'));
create policy feed_comments_staff_manage on public.feed_comments for all to authenticated
  using(public.is_studio_feed_moderator()) with check(public.is_studio_feed_moderator());

create policy feed_analytics_customer_insert on public.feed_analytics for insert to authenticated
  with check(user_id=auth.uid() and (post_id is null or exists(select 1 from public.feed_posts p where p.id=post_id and p.brand='studio')));
create policy feed_analytics_staff_read on public.feed_analytics for select to authenticated
  using(public.is_studio_feed_moderator());

-- Clients can withdraw consent at any time. The security-definer RPC prevents clients
-- from changing moderation fields or publishing/unpublishing arbitrary posts.
create or replace function public.withdraw_feed_submission(p_submission_id uuid)
returns boolean language plpgsql security definer set search_path=public
as $withdraw$
declare v_post_id uuid;
begin
  select fs.post_id into v_post_id
  from public.feed_submissions fs
  where fs.id=p_submission_id and fs.submitted_by=auth.uid()
    and fs.consent_withdrawn_at is null;
  if v_post_id is null then return false; end if;

  update public.feed_submissions
    set consent_withdrawn_at=now()
    where id=p_submission_id and submitted_by=auth.uid();
  update public.feed_posts
    set status='removed', is_featured=false, updated_at=now()
    where id=v_post_id and source='client';
  insert into public.feed_analytics(post_id,user_id,event_type,metadata)
    values(v_post_id,auth.uid(),'report',jsonb_build_object('reason','consent_withdrawn'));
  return true;
end;
$withdraw$;
revoke all on function public.withdraw_feed_submission(uuid) from public;
grant execute on function public.withdraw_feed_submission(uuid) to authenticated;

-- Only staff can request changes; the customer sees the note on their submission.
drop policy if exists feed_posts_public_read on public.feed_posts;
create policy feed_posts_public_read on public.feed_posts for select to anon,authenticated
  using(brand='studio' and status='published' and visibility='public'
    and (published_at is null or published_at <= now())
    and (publish_until is null or publish_until > now()));
drop policy if exists feed_media_public_read on public.feed_media;
create policy feed_media_public_read on public.feed_media for select to anon,authenticated
  using(exists(select 1 from public.feed_posts p where p.id=post_id and p.brand='studio'
    and p.status='published' and p.visibility='public'
    and (p.published_at is null or p.published_at<=now())
    and (p.publish_until is null or p.publish_until>now())));
create policy feed_submission_storage_staff_delete on storage.objects for delete to authenticated
  using(bucket_id='feed-submissions' and public.is_studio_feed_moderator());

create policy feed_posts_client_submission_read on public.feed_posts for select to authenticated
  using(source='client' and created_by=auth.uid());

-- Explicit Data API grants complement RLS row policies.
grant select on public.feed_categories to anon, authenticated;
grant insert, update, delete on public.feed_categories to authenticated;
grant select on public.feed_sections to anon, authenticated;
grant insert, update, delete on public.feed_sections to authenticated;
grant select, insert, update, delete on public.feed_comments to authenticated;
grant select on public.feed_comments to anon;
grant insert, select on public.feed_analytics to authenticated;

-- The client uses the authenticated Edge Function for consent withdrawal.
-- Remove the unused SECURITY DEFINER RPC from the exposed public schema.
drop function if exists public.withdraw_feed_submission(uuid);

-- The profile bootstrap runs only as an auth.users trigger, not as a callable API.
revoke all on function public.handle_new_profile() from public, anon, authenticated;
