-- SBLift Community: photos on posts (up to 4). Follows milestone1.sql. Applied to STAGING only; kept outside
-- supabase/migrations/ until it's promoted (as 20261221000200_community_photos.sql).
--
-- Files live in a PRIVATE bucket (post-photos). Reading one goes through the post's own rule, _can_view_post_id,
-- in the storage policy, so a photo is never easier to reach than its post. The app never hands out signed
-- links (they outlive deletion in the CDN's cache); /community/photo/… checks access each time. The app re-encodes every photo on the
-- device first (about 1,600 px), which also drops location and camera details.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-photos', 'post-photos', false, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create table public.post_photos (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  position smallint not null check (position between 0 and 3),
  path text not null unique check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'),
  width integer not null check (width between 1 and 4096),
  height integer not null check (height between 1 and 4096),
  created_at timestamptz not null default now(),
  unique (post_id, position)
);

-- A post needs words, a photo, or both (create_post enforces it; this keeps the row honest).
alter table public.posts add column photo_count smallint not null default 0 check (photo_count between 0 and 4);
alter table public.posts drop constraint posts_check;
alter table public.posts add constraint posts_has_content check (removed_at is not null or body is not null or photo_count > 0);

-- ───────────── Access ─────────────
-- The post's rule, plus: a moderator while there's an open report about that post.
create function public.can_view_post_photos(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    public._can_view_post_id(auth.uid(), p_post)
    or (public._is_moderator(auth.uid()) and exists (
      select 1 from public.reports r where r.target_type = 'post' and r.target_id = p_post and r.status = 'open')))
$$;

create function public.can_read_post_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    split_part(p_name, '/', 1) = auth.uid()::text
    or exists (select 1 from public.post_photos f where f.path = p_name and public.can_view_post_photos(f.post_id)))
$$;

-- <your id>/<uuid>.webp|jpg; at most 8 files not on a post yet, and 400 in all.
create function public.can_upload_post_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(webp|jpg)$')
    and (select count(*) < 400 and count(*) filter (where not exists (
           select 1 from public.post_photos f where f.path = o.name)) < 8
         from storage.objects o
         where o.bucket_id = 'post-photos' and split_part(o.name, '/', 1) = auth.uid()::text)
$$;

alter table public.post_photos enable row level security;
revoke all on public.post_photos from anon, authenticated;
grant select on public.post_photos to authenticated;
grant all on public.post_photos to service_role;
create policy post_photos_visible on public.post_photos for select to authenticated
  using (public.can_view_post_photos(post_id));

create policy post_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'post-photos' and public.can_upload_post_photo(name));
create policy post_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'post-photos' and public.can_read_post_photo(name));
-- Your own files only (a removed post's files are deleted by the server). No update policy: never overwritten.
create policy post_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'post-photos' and split_part(name, '/', 1) = auth.uid()::text);

-- A moderator removing a post takes its photos off it at once, whoever calls the removal.
create function public._removed_post_drops_photos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.removed_at is not null and old.removed_at is null then
    delete from public.post_photos where post_id = new.id;
    new.photo_count := 0;
  end if;
  return new;
end;
$$;
create trigger posts_removed_drop_photos before update on public.posts
  for each row execute function public._removed_post_drops_photos();

-- ───────────── Posting ─────────────
-- Same as Milestone 1, plus p_photos: [{"path","width","height"}, …] of files the caller just uploaded.
drop function public.create_post(uuid, text, text, public.post_audience, boolean, boolean);
create function public.create_post(
  p_client_id uuid, p_body text, p_category text, p_audience public.post_audience,
  p_comments_enabled boolean default true, p_confirm_broad boolean default false, p_photos jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_photos jsonb := coalesce(p_photos, '[]'::jsonb);
  v_n integer;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_client_id is null or p_audience is null then raise exception 'invalid_request'; end if;
  select id into v_id from public.posts where author_id = v_uid and client_id = p_client_id;
  if v_id is not null then return v_id; end if;
  if not exists (select 1 from public.profiles where id = v_uid and username is not null) then
    raise exception 'onboarding_required';
  end if;
  if jsonb_typeof(v_photos) <> 'array' then raise exception 'invalid_request'; end if;
  v_n := jsonb_array_length(v_photos);
  if v_n > 4 then raise exception 'too_many_photos'; end if;
  if v_body is null and v_n = 0 then raise exception 'post_empty'; end if;
  if char_length(v_body) > 2000 then raise exception 'post_too_long'; end if;
  if p_category is not null and p_category not in ('form_check', 'physique', 'question') then
    raise exception 'invalid_request';
  end if;
  if p_category = 'physique' and p_audience <> 'friends' and not coalesce(p_confirm_broad, false) then
    raise exception 'confirm_audience';
  end if;
  -- Every photo: the caller's own uploaded file, not already on a post.
  if exists (
    select 1 from jsonb_array_elements(v_photos) e
    where coalesce(split_part(e->>'path', '/', 1), '') <> v_uid::text
       or not exists (select 1 from storage.objects o where o.bucket_id = 'post-photos' and o.name = e->>'path')
       or exists (select 1 from public.post_photos f where f.path = e->>'path')) then
    raise exception 'photo_missing';
  end if;
  insert into public.posts (author_id, client_id, body, feedback_category, audience, comments_enabled, photo_count)
  values (v_uid, p_client_id, v_body, p_category, p_audience, coalesce(p_comments_enabled, true), v_n)
  returning id into v_id;
  insert into public.post_photos (post_id, position, path, width, height)
  select v_id, (t.n - 1)::smallint, t.e->>'path', (t.e->>'width')::integer, (t.e->>'height')::integer
  from jsonb_array_elements(v_photos) with ordinality as t(e, n);
  return v_id;
end;
$$;

-- Reading: Milestone 1's shape plus photos and how many comments the author marked helpful.
create or replace function public._post_json(p_viewer uuid, p_post uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'body', p.body, 'category', p.feedback_category, 'audience', p.audience,
    'comments_enabled', p.comments_enabled, 'created_at', p.created_at,
    'removed', p.removed_at is not null, 'mine', p.author_id = p_viewer,
    'author', jsonb_build_object('id', a.id, 'username', a.username, 'display_name', a.display_name, 'avatar_path', a.avatar_path),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'width', f.width, 'height', f.height) order by f.position)
                        from public.post_photos f where f.post_id = p.id), '[]'::jsonb),
    'comment_count', n.live, 'helpful_count', n.helpful)
  from public.posts p join public.profiles a on a.id = p.author_id
  cross join lateral (
    select count(*) as live, count(*) filter (where c.helpful_at is not null) as helpful
    from public.comments c
    where c.post_id = p.id and c.deleted_at is null
      and (c.author_id is null or not public._blocked(p_viewer, c.author_id))) n
  where p.id = p_post and public._can_view_post(p_viewer, p.author_id, p.audience, p.removed_at)
$$;

-- ───────────── Cleaning up files ─────────────
-- Account deletion: your own files, so the app can remove them.
create function public.my_post_photo_paths()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.name), '{}') from storage.objects o
  where o.bucket_id = 'post-photos' and auth.uid() is not null and split_part(o.name, '/', 1) = auth.uid()::text
$$;

-- Daily job (service role): files older than an hour that no post uses.
create function public.post_photo_orphans()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.name), '{}') from storage.objects o
  where o.bucket_id = 'post-photos' and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.post_photos f where f.path = o.name)
$$;

revoke execute on function
  public.can_view_post_photos(uuid), public.can_read_post_photo(text), public.can_upload_post_photo(text),
  public._removed_post_drops_photos(),
  public.create_post(uuid, text, text, public.post_audience, boolean, boolean, jsonb),
  public._post_json(uuid, uuid), public.my_post_photo_paths(), public.post_photo_orphans()
  from public, anon, authenticated;
grant execute on function
  public.can_view_post_photos(uuid), public.can_read_post_photo(text), public.can_upload_post_photo(text),
  public.create_post(uuid, text, text, public.post_audience, boolean, boolean, jsonb),
  public.my_post_photo_paths()
  to authenticated;
grant execute on function public.post_photo_orphans() to service_role;
