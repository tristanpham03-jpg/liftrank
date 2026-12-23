-- SBLift Community: progress photos on your profile. Follows photos.sql. Kept outside supabase/migrations/ until it's
-- promoted; scripts/staging-sql-test.mjs runs it with its test in a transaction that is rolled back.
--
-- A dated photo with a pose. Only you can see it until you choose who else can: audience null = Only you, otherwise
-- the posts' own audiences and rule (_can_view_post). Files live in their own PRIVATE bucket (progress-photos), next to
-- a small copy for grids ("….webp" and "…-s.webp"); reading either goes through the photo's rule.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('progress-photos', 'progress-photos', false, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  path text not null unique check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'),
  width integer not null check (width between 1 and 4096),
  height integer not null check (height between 1 and 4096),
  pose text not null check (pose in ('front', 'side', 'back')),
  taken_on date not null check (taken_on >= date '1950-01-01'),
  -- null = Only you.
  audience public.post_audience,
  created_at timestamptz not null default now()
);
create index progress_photos_user_idx on public.progress_photos (user_id, taken_on desc, created_at desc);

-- ───────────── Access ─────────────
-- THE rule for progress photos. The owner first: _can_view_post says no to a null audience before it looks at who's asking.
create function public._can_view_progress_photo(p_viewer uuid, p_owner uuid, p_audience public.post_audience)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_viewer is null or p_owner is null then false
    when p_owner = p_viewer then true
    when p_audience is null then false
    else public._can_view_post(p_viewer, p_owner, p_audience, null)
  end
$$;

-- The policies' wrapper: the rule above, plus a moderator while there's an open report about that photo.
create function public.can_view_progress_photo(p_id uuid, p_owner uuid, p_audience public.post_audience)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public._can_view_progress_photo(auth.uid(), p_owner, p_audience)
    or (public._is_moderator(auth.uid()) and exists (
      select 1 from public.reports r where r.target_type = 'progress_photo' and r.target_id = p_id and r.status = 'open'))
$$;

-- The photo a file belongs to: its own path, or the small copy's.
create function public._progress_photo_path(p_name text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$ select regexp_replace(p_name, '-s\.(webp|jpg)$', '.\1') $$;

create function public.can_read_progress_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    split_part(p_name, '/', 1) = auth.uid()::text
    or exists (select 1 from public.progress_photos f
               where f.path = public._progress_photo_path(p_name) and public.can_view_progress_photo(f.id, f.user_id, f.audience)))
$$;

-- <your id>/<uuid>.webp|jpg and its -s copy; at most 12 files not on your profile yet, and 1,000 in all (500 photos).
create function public.can_upload_progress_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}(-s)?\.(webp|jpg)$')
    and (select count(*) < 1000 and count(*) filter (where not exists (
           select 1 from public.progress_photos f where f.path = public._progress_photo_path(o.name))) < 12
         from storage.objects o
         where o.bucket_id = 'progress-photos' and split_part(o.name, '/', 1) = auth.uid()::text)
$$;

alter table public.progress_photos enable row level security;
revoke all on public.progress_photos from anon, authenticated;
grant select on public.progress_photos to authenticated;
grant all on public.progress_photos to service_role;
create policy progress_photos_visible on public.progress_photos for select to authenticated
  using (public.can_view_progress_photo(id, user_id, audience));

create policy progress_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'progress-photos' and public.can_upload_progress_file(name));
create policy progress_files_select on storage.objects for select to authenticated
  using (bucket_id = 'progress-photos' and public.can_read_progress_file(name));
-- Your own files only. No update policy: never overwritten.
create policy progress_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'progress-photos' and split_part(name, '/', 1) = auth.uid()::text);

-- ───────────── Your photos ─────────────
-- Shared checks. p_confirm_broad: required for anything beyond Friends, as for a physique post.
create function public._check_progress_photo(p_pose text, p_taken_on date, p_audience public.post_audience, p_confirm_broad boolean)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_pose is null or p_pose not in ('front', 'side', 'back') then raise exception 'invalid_pose'; end if;
  -- A day of slack: it can already be tomorrow where you are.
  if p_taken_on is null or p_taken_on < date '1950-01-01' or p_taken_on > (now() at time zone 'utc')::date + 1 then
    raise exception 'invalid_photo_date';
  end if;
  if p_audience in ('community', 'followers') and not coalesce(p_confirm_broad, false) then
    raise exception 'confirm_photo_audience';
  end if;
end;
$$;

create function public.add_progress_photo(
  p_path text, p_width integer, p_height integer, p_pose text, p_taken_on date,
  p_audience public.post_audience default null, p_confirm_broad boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and username is not null) then
    raise exception 'onboarding_required';
  end if;
  -- A retried Save returns the photo it already made.
  select id into v_id from public.progress_photos where path = p_path and user_id = v_uid;
  if v_id is not null then return v_id; end if;
  perform public._check_progress_photo(p_pose, p_taken_on, p_audience, p_confirm_broad);
  if coalesce(split_part(p_path, '/', 1), '') <> v_uid::text or p_path ~ '-s\.'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'progress-photos' and o.name = p_path) then
    raise exception 'photo_missing';
  end if;
  if (select count(*) from public.progress_photos where user_id = v_uid) >= 500 then raise exception 'too_many_progress_photos'; end if;
  insert into public.progress_photos (user_id, path, width, height, pose, taken_on, audience)
  values (v_uid, p_path, p_width, p_height, p_pose, p_taken_on, p_audience)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.update_progress_photo(
  p_id uuid, p_pose text, p_taken_on date, p_audience public.post_audience, p_confirm_broad boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_was public.post_audience;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select audience into v_was from public.progress_photos where id = p_id and user_id = v_uid;
  if not found then raise exception 'not_found'; end if;
  -- Leaving the audience as it was needs no second confirmation (e.g. correcting the date).
  perform public._check_progress_photo(p_pose, p_taken_on, p_audience,
    coalesce(p_confirm_broad, false) or p_audience is not distinct from v_was);
  update public.progress_photos set pose = p_pose, taken_on = p_taken_on, audience = p_audience
  where id = p_id and user_id = v_uid;
end;
$$;

-- Returns the file's path, so the app can delete the files.
create function public.delete_progress_photo(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  delete from public.progress_photos where id = p_id and user_id = auth.uid() returning path into v_path;
  if v_path is null then raise exception 'not_found'; end if;
  return v_path;
end;
$$;

-- ───────────── Cleaning up files ─────────────
create function public.my_progress_photo_paths()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.name), '{}') from storage.objects o
  where o.bucket_id = 'progress-photos' and auth.uid() is not null and split_part(o.name, '/', 1) = auth.uid()::text
$$;

-- Daily job (service role): files older than an hour that no photo uses.
create function public.progress_photo_orphans()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.name), '{}') from storage.objects o
  where o.bucket_id = 'progress-photos' and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.progress_photos f where f.path = public._progress_photo_path(o.name))
$$;

-- ───────────── Reports and moderation (existing functions, same signatures, extended) ─────────────
alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('lift', 'profile', 'group', 'post', 'comment', 'progress_photo'));
alter table public.reports drop constraint reports_action_check;
alter table public.reports add constraint reports_action_check check (action is null or action in (
  'dismiss', 'remove_avatar', 'clear_profile_text', 'clear_lift_note', 'clear_group_text',
  'remove_post', 'remove_comment', 'remove_progress_photo'));

create or replace function public.submit_report(p_target_type text, p_target_id uuid, p_category text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
  v_ok boolean;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_category is null or p_category not in ('spam', 'harassment', 'inappropriate', 'other') then
    raise exception 'invalid_report';
  end if;
  if char_length(coalesce(v_details, '')) > 500 then raise exception 'reason_too_long'; end if;
  v_ok := case p_target_type
    when 'profile' then p_target_id <> v_uid and exists (select 1 from public.profiles where id = p_target_id)
    when 'lift' then exists (
      select 1 from public.lifts l
      where l.id = p_target_id and l.user_id <> v_uid and l.deleted_at is null
        and public._can_view_lift(v_uid, l.id, l.user_id, l.visibility))
    when 'group' then public._member(p_target_id, v_uid)
    -- A post you can see and didn't write.
    when 'post' then exists (
      select 1 from public.posts p
      where p.id = p_target_id and p.author_id <> v_uid and p.removed_at is null
        and public._can_view_post(v_uid, p.author_id, p.audience, p.removed_at))
    -- A live comment by someone else, on a post you can see, not across a block.
    when 'comment' then exists (
      select 1 from public.comments c join public.posts p on p.id = c.post_id
      where c.id = p_target_id and c.deleted_at is null and c.author_id is not null and c.author_id <> v_uid
        and not public._blocked(v_uid, c.author_id)
        and public._can_view_post(v_uid, p.author_id, p.audience, p.removed_at))
    -- Someone else's progress photo that you can see.
    when 'progress_photo' then exists (
      select 1 from public.progress_photos f
      where f.id = p_target_id and f.user_id <> v_uid and public._can_view_progress_photo(v_uid, f.user_id, f.audience))
    else false
  end;
  if not coalesce(v_ok, false) then raise exception 'not_found'; end if;
  if exists (select 1 from public.reports where reporter_id = v_uid and target_type = p_target_type
             and target_id = p_target_id and status = 'open') then
    raise exception 'already_reported';
  end if;
  if (select count(*) from public.reports where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'too_many_reports';
  end if;
  insert into public.reports (reporter_id, target_type, target_id, category, reason)
  values (v_uid, p_target_type, p_target_id, p_category, coalesce(v_details, p_category));
end;
$$;

create or replace function public.mod_reports()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public._is_moderator(auth.uid()) then raise exception 'forbidden'; end if;
  return (
    select coalesce(jsonb_agg(x order by x->>'first_at'), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'target_type', r.target_type,
        'target_id', r.target_id,
        'count', count(*),
        'categories', jsonb_agg(distinct r.category),
        'details', (jsonb_agg(r.reason order by r.created_at desc) filter (where r.reason not in ('spam', 'harassment', 'inappropriate', 'other'))),
        'first_at', min(r.created_at),
        'target', case r.target_type
          when 'profile' then (
            select jsonb_build_object('username', p.username, 'display_name', p.display_name, 'bio', p.bio, 'avatar_path', p.avatar_path)
            from public.profiles p where p.id = r.target_id)
          when 'lift' then (
            select jsonb_build_object('username', p.username, 'exercise', e.name, 'notes', l.notes, 'reps', l.reps,
                                      'entered_weight', l.entered_weight, 'entered_unit', l.entered_unit, 'lift_id', l.id)
            from public.lifts l join public.profiles p on p.id = l.user_id join public.exercises e on e.id = l.exercise_id
            where l.id = r.target_id)
          when 'group' then (
            select jsonb_build_object('name', g.name, 'description', g.description) from public.groups g where g.id = r.target_id)
          when 'post' then (
            select jsonb_build_object('username', a.username, 'body', p.body, 'category', p.feedback_category,
                                      'audience', p.audience, 'created_at', p.created_at, 'removed', p.removed_at is not null)
            from public.posts p join public.profiles a on a.id = p.author_id where p.id = r.target_id)
          when 'comment' then (
            select jsonb_build_object('username', a.username, 'body', c.body, 'post_id', c.post_id,
                                      'created_at', c.created_at, 'deleted', c.deleted_at is not null)
            from public.comments c left join public.profiles a on a.id = c.author_id where c.id = r.target_id)
          when 'progress_photo' then (
            select jsonb_build_object('username', a.username, 'audience', f.audience, 'created_at', f.created_at)
            from public.progress_photos f join public.profiles a on a.id = f.user_id where f.id = r.target_id)
        end
      ) as x
      from public.reports r
      where r.status = 'open'
      group by r.target_type, r.target_id
      order by min(r.created_at)
      limit 100
    ) q
  );
end;
$$;

create or replace function public.mod_resolve_reports(p_target_type text, p_target_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_remove text;
begin
  if not public._is_moderator(v_uid) then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.reports where target_type = p_target_type and target_id = p_target_id and status = 'open') then
    raise exception 'not_found';
  end if;
  if p_action = 'remove_avatar' and p_target_type = 'profile' then
    select avatar_path into v_remove from public.profiles where id = p_target_id;
    update public.profiles set avatar_path = null where id = p_target_id;
  elsif p_action = 'clear_profile_text' and p_target_type = 'profile' then
    update public.profiles set bio = null, display_name = username where id = p_target_id;
  elsif p_action = 'clear_lift_note' and p_target_type = 'lift' then
    update public.lifts set notes = null where id = p_target_id;
  elsif p_action = 'clear_group_text' and p_target_type = 'group' then
    update public.groups set description = null where id = p_target_id;
  elsif p_action = 'remove_post' and p_target_type = 'post' then
    -- The text goes; the row stays (removed) so the report keeps its record. The author sees "removed".
    update public.posts set body = null, removed_at = coalesce(removed_at, now()), removed_by = v_uid where id = p_target_id;
    delete from public.notifications where post_id = p_target_id;
  elsif p_action = 'remove_comment' and p_target_type = 'comment' then
    perform public._remove_comment(p_target_id);
  elsif p_action = 'remove_progress_photo' and p_target_type = 'progress_photo' then
    -- Gone for everyone at once; the app then deletes the files (the daily job is the backstop).
    delete from public.progress_photos where id = p_target_id;
  elsif p_action <> 'dismiss' then
    raise exception 'invalid_report';
  end if;
  update public.reports
  set status = case when p_action = 'dismiss' then 'dismissed' else 'reviewed' end,
      action = p_action, reviewed_by = v_uid, reviewed_at = now()
  where target_type = p_target_type and target_id = p_target_id and status = 'open';
  return jsonb_build_object('remove_paths', case when v_remove is null then '[]'::jsonb else jsonb_build_array(v_remove) end);
end;
$$;

-- ───────────── Access to functions ─────────────
revoke execute on function
  public._can_view_progress_photo(uuid, uuid, public.post_audience),
  public.can_view_progress_photo(uuid, uuid, public.post_audience),
  public._progress_photo_path(text), public.can_read_progress_file(text), public.can_upload_progress_file(text),
  public._check_progress_photo(text, date, public.post_audience, boolean),
  public.add_progress_photo(text, integer, integer, text, date, public.post_audience, boolean),
  public.update_progress_photo(uuid, text, date, public.post_audience, boolean),
  public.delete_progress_photo(uuid), public.my_progress_photo_paths(), public.progress_photo_orphans()
  from public, anon, authenticated;
grant execute on function
  public.can_view_progress_photo(uuid, uuid, public.post_audience),
  public.can_read_progress_file(text), public.can_upload_progress_file(text),
  public.add_progress_photo(text, integer, integer, text, date, public.post_audience, boolean),
  public.update_progress_photo(uuid, text, date, public.post_audience, boolean),
  public.delete_progress_photo(uuid), public.my_progress_photo_paths()
  to authenticated;
grant execute on function public.progress_photo_orphans() to service_role;
