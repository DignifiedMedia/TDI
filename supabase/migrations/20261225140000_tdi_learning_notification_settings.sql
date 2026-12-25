-- Persist TDI learning notification choices in the shared Dignified Media account.
-- Course and learning events use the existing private studio notification inbox and push queue.

alter table public.studio_notification_preferences
  add column if not exists course_announcements boolean not null default true,
  add column if not exists lesson_reminders boolean not null default true,
  add column if not exists enrollment_progress_updates boolean not null default true,
  add column if not exists course_completion_updates boolean not null default true;

alter table public.studio_notifications
  drop constraint if exists studio_notifications_notification_type_check;

alter table public.studio_notifications
  add constraint studio_notifications_notification_type_check
  check (notification_type in (
    'booking_reminder','booking_update','gallery_update','storage_renewal',
    'storage_grace','occasion_reminder','studio_news','new_message','payment_update',
    'course_announcement','lesson_reminder','enrollment_update','course_completion'
  ));

create or replace function public.notify_institute_course_published()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient uuid;
begin
  if new.status <> 'published' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'published' then
    return new;
  end if;

  for recipient in
    select distinct e.student_id
    from public.enrollments e
    where e.course_id = new.id
      and e.status = 'active'
  loop
    if exists (
      select 1 from public.studio_notification_preferences p
      where p.user_id = recipient and p.course_announcements = false
    ) then
      continue;
    end if;

    insert into public.studio_notifications(
      user_id, notification_type, title, body, action_path, dedupe_key
    )
    values(
      recipient,
      'course_announcement',
      'A course is now available',
      left('New learning content is available in ' || new.title || '. Open Dignified Media to continue learning.', 500),
      '/',
      format('institute-course:%s:published:%s', new.id, coalesce(new.updated_at, new.created_at))
    )
    on conflict (dedupe_key) do nothing;
  end loop;

  return new;
end;
$$;

revoke all on function public.notify_institute_course_published() from public, anon, authenticated;

drop trigger if exists institute_course_published_notification on public.courses;
create trigger institute_course_published_notification
after insert or update on public.courses
for each row
execute function public.notify_institute_course_published();


create or replace function public.notify_institute_lesson_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  course_title text;
  recipient uuid;
begin
  select c.title into course_title
  from public.course_modules m
  join public.courses c on c.id = m.course_id
  where m.id = new.module_id
    and c.status = 'published';

  if course_title is null then
    return new;
  end if;

  for recipient in
    select distinct e.student_id
    from public.enrollments e
    join public.course_modules m on m.course_id = e.course_id
    where m.id = new.module_id
      and e.status = 'active'
  loop
    if exists (
      select 1 from public.studio_notification_preferences p
      where p.user_id = recipient and p.lesson_reminders = false
    ) then
      continue;
    end if;

    insert into public.studio_notifications(
      user_id, notification_type, title, body, action_path, dedupe_key
    )
    values(
      recipient,
      'lesson_reminder',
      'A new lesson is available',
      left('A new lesson, ' || new.title || ', has been added to ' || course_title || '. Continue your learning in Dignified Media.', 500),
      '/',
      format('institute-lesson:%s:user:%s', new.id, recipient)
    )
    on conflict (dedupe_key) do nothing;
  end loop;

  return new;
end;
$$;

revoke all on function public.notify_institute_lesson_added() from public, anon, authenticated;

drop trigger if exists institute_lesson_added_notification on public.lessons;
create trigger institute_lesson_added_notification
after insert on public.lessons
for each row
execute function public.notify_institute_lesson_added();

create or replace function public.notify_institute_enrollment_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  course_title text;
  event_type text;
  notification_title text;
  notification_body text;
  status_key text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  if new.status not in ('active', 'completed') then
    return new;
  end if;

  select c.title into course_title
  from public.courses c
  where c.id = new.course_id;

  if new.status = 'completed' then
    event_type := 'course_completion';
    notification_title := 'Course completed';
    notification_body := 'You have completed ' || coalesce(course_title, 'your course') || '. Check your learning area for completion information.';
    status_key := 'completed';
  else
    event_type := 'enrollment_update';
    notification_title := 'Your course enrolment is active';
    notification_body := 'You can now continue learning in ' || coalesce(course_title, 'your course') || '.';
    status_key := 'active';
  end if;

  if (new.status = 'completed' and exists (
        select 1 from public.studio_notification_preferences p
        where p.user_id = new.student_id and p.course_completion_updates = false
      )) or (new.status = 'active' and exists (
        select 1 from public.studio_notification_preferences p
        where p.user_id = new.student_id and p.enrollment_progress_updates = false
      )) then
    return new;
  end if;

  insert into public.studio_notifications(
    user_id, notification_type, title, body, action_path, dedupe_key
  )
  values(
    new.student_id,
    event_type,
    notification_title,
    left(notification_body, 500),
    '/',
    format('institute-enrollment:%s:%s', new.id, status_key)
  )
  on conflict (dedupe_key) do nothing;

  return new;
end;
$$;

revoke all on function public.notify_institute_enrollment_status() from public, anon, authenticated;

drop trigger if exists institute_enrollment_status_notification on public.enrollments;
create trigger institute_enrollment_status_notification
after insert or update on public.enrollments
for each row
execute function public.notify_institute_enrollment_status();

create or replace function public.notify_institute_lesson_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  course_title text;
  lesson_title text;
begin
  if new.status <> 'completed' and new.progress_percent < 100 then
    return new;
  end if;
  if tg_op = 'UPDATE'
    and (old.status = 'completed' or old.progress_percent >= 100) then
    return new;
  end if;

  select c.title, l.title
    into course_title, lesson_title
  from public.enrollments e
  join public.lessons l on l.id = new.lesson_id
  join public.course_modules m on m.id = l.module_id
  join public.courses c on c.id = m.course_id
  where e.id = new.enrollment_id
    and e.student_id = new.student_id
    and e.status = 'active'
    and c.status = 'published';

  if course_title is null then
    return new;
  end if;

  if exists (
    select 1 from public.studio_notification_preferences p
    where p.user_id = new.student_id and p.enrollment_progress_updates = false
  ) then
    return new;
  end if;

  insert into public.studio_notifications(
    user_id, notification_type, title, body, action_path, dedupe_key
  )
  values(
    new.student_id,
    'enrollment_update',
    'Lesson completed',
    left('You completed ' || coalesce(lesson_title, 'a lesson') || ' in ' || course_title || '. Your learning progress has been saved.', 500),
    '/',
    format('institute-lesson-progress:%s:completed', new.id)
  )
  on conflict (dedupe_key) do nothing;

  return new;
end;
$$;

revoke all on function public.notify_institute_lesson_completion() from public, anon, authenticated;

drop trigger if exists institute_lesson_completion_notification on public.lesson_progress;
create trigger institute_lesson_completion_notification
after insert or update on public.lesson_progress
for each row
execute function public.notify_institute_lesson_completion();

comment on column public.studio_notification_preferences.course_announcements is 'Whether the user receives Dignified Institute course announcements.';
comment on column public.studio_notification_preferences.lesson_reminders is 'Whether the user receives Dignified Institute lesson reminders.';
comment on column public.studio_notification_preferences.enrollment_progress_updates is 'Whether the user receives enrolment and lesson progress updates.';
comment on column public.studio_notification_preferences.course_completion_updates is 'Whether the user receives course completion notifications.';
