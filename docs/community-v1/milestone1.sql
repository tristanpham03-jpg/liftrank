-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- SBLift Community — Milestone 1: text posts, follows, comments, reports (candidate migration)
--
-- STATUS: complete (no UNFINISHED sections), NEVER EXECUTED. No local Postgres; production is off-limits.
-- Kept in docs/ on purpose: `supabase db push` applies every file in supabase/migrations/ and this repo's CLI is
-- linked to PRODUCTION. Next step is scripts/staging-sql-test.mjs, which runs this file plus
-- milestone1.test.sql inside one transaction on the allow-listed STAGING project and rolls it back.
-- Only after that passes, and with the owner's approval, is it copied into supabase/migrations/ and applied to
-- staging with `--db-url`. Production: separate approval, later.
--
-- Supersedes the Milestone-1 parts of schema-draft.sql. Deliberately left out (later milestones): media,
-- attachments, profile context, Find people.
--
-- Conventions (CLAUDE.md): RLS on every table; writes only through functions; SECURITY DEFINER functions use
-- `set search_path = ''` and auth.uid(), never a trusted user-id argument; execute revoked from everyone and
-- granted explicitly at the end. Re-defined existing functions keep their signatures, so their grants stand.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════

-- Community = any signed-in user. Followers = active open followers of a public profile, plus approved friends.
-- Friends = approved friends only.
create type public.post_audience as enum ('community', 'followers', 'friends');

-- ───────────── Follows ─────────────
-- Open and one-way, only to public profiles. A follow counts only while the followee's profile is public:
-- switching to friends-only or private keeps the rows but makes them DORMANT (they grant nothing and no one new
-- can follow). Switching back reactivates them. The owner can remove any follower at any time. A block deletes
-- follows both ways.
create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index follows_followee_idx on public.follows (followee_id, created_at desc);

-- ───────────── Posts (text only in Milestone 1) ─────────────
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  -- Client-generated: a retried or double-tapped Publish makes one post.
  client_id uuid not null,
  -- null only after a moderator removed the post (the row stays as the report's record).
  body text check (body is null or char_length(body) between 1 and 2000),
  -- null = just sharing; otherwise the kind of feedback the author wants.
  feedback_category text check (feedback_category in ('form_check', 'physique', 'question')),
  audience public.post_audience not null,
  comments_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  unique (author_id, client_id),
  check (removed_at is not null or body is not null)
);
create index posts_author_idx on public.posts (author_id, created_at desc, id desc);
create index posts_community_idx on public.posts (created_at desc, id desc)
  where audience = 'community' and removed_at is null;

-- ───────────── Comments (one level of replies) ─────────────
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  -- null only on a placeholder left by prepare_community_deletion. CASCADE is the backstop if that step is
  -- skipped: the author's comments still go with the account (replies under them go too, in that case).
  author_id uuid references public.profiles (id) on delete cascade,
  parent_id uuid references public.comments (id) on delete cascade,
  body text check (body is null or char_length(body) between 1 and 1000),
  helpful_at timestamptz,
  created_at timestamptz not null default now(),
  -- Deleted but kept because replies hang under it: body null, shown as "Deleted comment".
  deleted_at timestamptz,
  check ((deleted_at is null) = (body is not null))
);
create index comments_post_idx on public.comments (post_id, created_at);
create index comments_parent_idx on public.comments (parent_id) where parent_id is not null;
create index comments_author_idx on public.comments (author_id, created_at desc) where author_id is not null;

-- ───────────── Existing tables, extended ─────────────
alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('lift', 'profile', 'group', 'post', 'comment'));
alter table public.reports drop constraint reports_action_check;
alter table public.reports add constraint reports_action_check check (action is null or action in (
  'dismiss', 'remove_avatar', 'clear_profile_text', 'clear_lift_note', 'clear_group_text',
  'remove_post', 'remove_comment'));

alter table public.notifications add column post_id uuid references public.posts (id) on delete cascade;
alter table public.notifications add column comment_id uuid references public.comments (id) on delete cascade;
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'friend_request', 'friend_accepted', 'passed', 'first_place', 'group_joined',
  'proof_requested', 'proof_response', 'proof_reviewed',
  'gym_record', 'monthly_champion', 'achievement',
  'new_follower', 'post_comment', 'comment_reply', 'comment_helpful'
));

alter table public.user_settings add column notify_follows boolean not null default true;
alter table public.user_settings add column notify_comments boolean not null default true;
grant update (notify_follows, notify_comments) on public.user_settings to authenticated;

-- ───────────── Access rules ─────────────
-- An ACTIVE follow: the row exists and the followee's profile is public right now.
create function public._follows(p_follower uuid, p_followee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.follows f join public.profiles p on p.id = f.followee_id
    where f.follower_id = p_follower and f.followee_id = p_followee and p.profile_visibility = 'public')
$$;

-- THE rule for posts; comments and notifications inherit it. Mirrors _can_view_lift.
create function public._can_view_post(p_viewer uuid, p_author uuid, p_audience public.post_audience, p_removed_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_viewer is null or p_author is null or p_audience is null then false
    when p_author = p_viewer then true
    when p_removed_at is not null then false
    when public._blocked(p_viewer, p_author) then false
    when p_audience = 'community' then true
    when p_audience = 'followers' then public._follows(p_viewer, p_author) or public._friends(p_viewer, p_author)
    when p_audience = 'friends' then public._friends(p_viewer, p_author)
    else false
  end
$$;

create function public._can_view_post_id(p_viewer uuid, p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select public._can_view_post(p_viewer, p.author_id, p.audience, p.removed_at)
                   from public.posts p where p.id = p_post), false)
$$;

-- Policy wrappers (same arrangement as can_view_lift / is_blocked_with_me): auth.uid() inside, granted to
-- authenticated, so the helpers above stay ungranted.
create function public.can_view_post(p_author uuid, p_audience public.post_audience, p_removed_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public._can_view_post(auth.uid(), p_author, p_audience, p_removed_at) $$;

create function public.can_view_post_id(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public._can_view_post_id(auth.uid(), p_post) $$;

-- ───────────── RLS ─────────────
alter table public.follows enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
revoke all on public.follows, public.posts, public.comments from anon, authenticated;
grant select on public.follows, public.posts, public.comments to authenticated;
create policy follows_own on public.follows for select to authenticated
  using (follower_id = auth.uid() or followee_id = auth.uid());
create policy posts_visible on public.posts for select to authenticated
  using (public.can_view_post(author_id, audience, removed_at));
create policy comments_visible on public.comments for select to authenticated
  using (public.can_view_post_id(post_id) and (author_id is null or not public.is_blocked_with_me(author_id)));

-- ───────────── Triggers ─────────────
create function public._block_drops_follows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and followee_id = new.blocked_id)
     or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  return new;
end;
$$;
create trigger blocks_drop_follows after insert on public.blocks
  for each row execute function public._block_drops_follows();

-- Accounts younger than a day get tighter limits.
create function public._community_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new boolean;
  v_n integer;
begin
  if tg_table_name = 'posts' then
    select p.created_at > now() - interval '24 hours' into v_new from public.profiles p where p.id = new.author_id;
    select count(*) into v_n from public.posts where author_id = new.author_id and created_at > now() - interval '24 hours';
    if v_n >= (case when coalesce(v_new, true) then 3 else 20 end) then raise exception 'rate_limited'; end if;
  elsif tg_table_name = 'comments' then
    select p.created_at > now() - interval '24 hours' into v_new from public.profiles p where p.id = new.author_id;
    select count(*) into v_n from public.comments where author_id = new.author_id and created_at > now() - interval '1 hour';
    if v_n >= (case when coalesce(v_new, true) then 10 else 60 end) then raise exception 'rate_limited'; end if;
  elsif tg_table_name = 'follows' then
    select count(*) into v_n from public.follows where follower_id = new.follower_id and created_at > now() - interval '24 hours';
    if v_n >= 200 then raise exception 'rate_limited'; end if;
  end if;
  return new;
end;
$$;
create trigger posts_rate_limit before insert on public.posts
  for each row execute function public._community_rate_limit();
create trigger comments_rate_limit before insert on public.comments
  for each row execute function public._community_rate_limit();
create trigger follows_rate_limit before insert on public.follows
  for each row execute function public._community_rate_limit();

-- ───────────── Follow ─────────────
create function public.follow_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_notify boolean;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_user is null or p_user = v_uid then raise exception 'invalid_request'; end if;
  -- Blocked, missing, not onboarded and non-public profiles all answer the same.
  if public._blocked(v_uid, p_user)
     or not exists (select 1 from public.profiles where id = p_user and profile_visibility = 'public' and username is not null) then
    raise exception 'not_found';
  end if;
  insert into public.follows (follower_id, followee_id) values (v_uid, p_user) on conflict do nothing;
  if found then
    select s.notify_follows into v_notify from public.user_settings s where s.user_id = p_user;
    -- At most one follow notification per pair per day (follow/unfollow loops don't spam).
    if coalesce(v_notify, true) and not exists (
      select 1 from public.notifications
      where recipient_id = p_user and actor_id = v_uid and type = 'new_follower' and created_at > now() - interval '24 hours') then
      insert into public.notifications (recipient_id, actor_id, type) values (p_user, v_uid, 'new_follower');
    end if;
  end if;
end;
$$;

create function public.unfollow_user(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$ delete from public.follows where follower_id = auth.uid() and followee_id = p_user $$;

-- The person being followed removes a follower (works on dormant follows too).
create function public.remove_follower(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$ delete from public.follows where follower_id = p_user and followee_id = auth.uid() $$;

-- Your followers, newest first. active = false while your own profile isn't public.
create function public.my_followers(p_limit integer default 100, p_offset integer default 0)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', u.id, 'username', u.username, 'display_name', u.display_name, 'avatar_path', u.avatar_path,
    'since', q.created_at, 'active', q.active) order by q.created_at desc), '[]'::jsonb)
  from (
    select f.follower_id, f.created_at, me.profile_visibility = 'public' as active
    from public.follows f join public.profiles me on me.id = f.followee_id
    where auth.uid() is not null and f.followee_id = auth.uid()
      and not public._blocked(auth.uid(), f.follower_id)
    order by f.created_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
  ) q join public.profiles u on u.id = q.follower_id
$$;

-- What the follow button needs for one profile.
create function public.follow_state(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'following', exists (select 1 from public.follows where follower_id = auth.uid() and followee_id = p.id),
    'follows_you', public._follows(p.id, auth.uid()),
    'friends', public._friends(auth.uid(), p.id),
    'can_follow', p.id <> auth.uid() and p.profile_visibility = 'public' and p.username is not null,
    'followers', case when p.profile_visibility = 'public' or p.id = auth.uid()
      then (select count(*) from public.follows f where f.followee_id = p.id) end)
  from public.profiles p
  where auth.uid() is not null and p.id = p_user and not public._blocked(auth.uid(), p.id)
$$;

-- ───────────── Posts ─────────────
-- p_confirm_broad: required for a physique post going beyond Friends (the explicit choice before broader sharing).
create function public.create_post(
  p_client_id uuid, p_body text, p_category text, p_audience public.post_audience,
  p_comments_enabled boolean default true, p_confirm_broad boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_client_id is null or p_audience is null then raise exception 'invalid_request'; end if;
  -- A retried Publish returns the post it already made.
  select id into v_id from public.posts where author_id = v_uid and client_id = p_client_id;
  if v_id is not null then return v_id; end if;
  if not exists (select 1 from public.profiles where id = v_uid and username is not null) then
    raise exception 'onboarding_required';
  end if;
  if v_body is null then raise exception 'post_empty'; end if;
  if char_length(v_body) > 2000 then raise exception 'post_too_long'; end if;
  if p_category is not null and p_category not in ('form_check', 'physique', 'question') then
    raise exception 'invalid_request';
  end if;
  if p_category = 'physique' and p_audience <> 'friends' and not coalesce(p_confirm_broad, false) then
    raise exception 'confirm_audience';
  end if;
  insert into public.posts (author_id, client_id, body, feedback_category, audience, comments_enabled)
  values (v_uid, p_client_id, v_body, p_category, p_audience, coalesce(p_comments_enabled, true))
  returning id into v_id;
  return v_id;
end;
$$;

-- Author deletes: the row goes; comments and notifications cascade.
create function public.delete_post(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.posts where id = p_id and author_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- ───────────── Comments ─────────────
create function public.add_comment(p_post uuid, p_body text, p_parent uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_post public.posts%rowtype;
  v_parent public.comments%rowtype;
  v_id uuid;
  v_to uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_body is null then raise exception 'comment_empty'; end if;
  if char_length(v_body) > 1000 then raise exception 'comment_too_long'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and username is not null) then
    raise exception 'onboarding_required';
  end if;
  select * into v_post from public.posts where id = p_post;
  if v_post.id is null or not public._can_view_post(v_uid, v_post.author_id, v_post.audience, v_post.removed_at)
     or v_post.removed_at is not null then
    raise exception 'not_found';
  end if;
  if not v_post.comments_enabled then raise exception 'comments_off'; end if;
  if p_parent is not null then
    select * into v_parent from public.comments where id = p_parent and post_id = p_post;
    -- One level only; no replies to deleted comments or across a block.
    if v_parent.id is null or v_parent.parent_id is not null or v_parent.deleted_at is not null
       or (v_parent.author_id is not null and public._blocked(v_uid, v_parent.author_id)) then
      raise exception 'not_found';
    end if;
  end if;
  insert into public.comments (post_id, author_id, parent_id, body)
  values (p_post, v_uid, p_parent, v_body) returning id into v_id;

  -- Notify the parent's author (reply) or the post's author (comment), never yourself or across a block.
  v_to := case when p_parent is null then v_post.author_id else v_parent.author_id end;
  if v_to is not null and v_to <> v_uid and not public._blocked(v_uid, v_to)
     and coalesce((select s.notify_comments from public.user_settings s where s.user_id = v_to), true) then
    insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id)
    values (v_to, v_uid, case when p_parent is null then 'post_comment' else 'comment_reply' end, p_post, v_id);
  end if;
  return v_id;
end;
$$;

-- Internal: remove a comment, leaving a content-free placeholder if replies hang under it.
create function public._remove_comment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.comments where parent_id = p_id) then
    -- No author either: a deleted comment shouldn't say who wrote it, even to a direct table read.
    update public.comments set body = null, author_id = null, deleted_at = coalesce(deleted_at, now()), helpful_at = null where id = p_id;
    delete from public.notifications where comment_id = p_id;
  else
    delete from public.comments where id = p_id;
  end if;
end;
$$;

create function public.delete_comment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.comments where id = p_id and author_id = auth.uid() and deleted_at is null) then
    raise exception 'not_found';
  end if;
  perform public._remove_comment(p_id);
end;
$$;

-- The post's author marks (or unmarks) a comment as helpful.
create function public.set_comment_helpful(p_id uuid, p_helpful boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.comments%rowtype;
begin
  select c.* into v_c from public.comments c join public.posts p on p.id = c.post_id
  where c.id = p_id and p.author_id = v_uid and p.removed_at is null and c.deleted_at is null;
  if v_c.id is null then raise exception 'not_found'; end if;
  update public.comments set helpful_at = case when p_helpful then coalesce(helpful_at, now()) end where id = p_id;
  if p_helpful and v_c.helpful_at is null and v_c.author_id is not null and v_c.author_id <> v_uid
     and not public._blocked(v_uid, v_c.author_id)
     and coalesce((select s.notify_comments from public.user_settings s where s.user_id = v_c.author_id), true) then
    insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id)
    values (v_c.author_id, v_uid, 'comment_helpful', v_c.post_id, p_id);
  end if;
end;
$$;

-- ───────────── Reading ─────────────
-- One post as the viewer may see it (null if they may not).
create function public._post_json(p_viewer uuid, p_post uuid)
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
    'comment_count', (select count(*) from public.comments c
                      where c.post_id = p.id and c.deleted_at is null
                        and (c.author_id is null or not public._blocked(p_viewer, c.author_id))))
  from public.posts p join public.profiles a on a.id = p.author_id
  where p.id = p_post and public._can_view_post(p_viewer, p.author_id, p.audience, p.removed_at)
$$;

-- Feeds: newest first, keyset-paginated on (created_at, id); pass both cursor values or neither.
-- UNVERIFIED(perf): _post_json per row (comment count, block checks). Expected fine at beta volume; measure on
-- staging with seeded data before launch.
create function public.community_feed(p_before_at timestamptz default null, p_before_id uuid default null, p_limit integer default 20)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public._post_json(auth.uid(), q.id) order by q.created_at desc, q.id desc), '[]'::jsonb)
  from (
    select p.id, p.created_at from public.posts p
    where auth.uid() is not null and p.audience = 'community' and p.removed_at is null
      and not public._blocked(auth.uid(), p.author_id)
      and (p_before_at is null or (p.created_at, p.id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by p.created_at desc, p.id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) q
$$;

-- People you actively follow, your friends, and you: every audience they let you see.
create function public.following_feed(p_before_at timestamptz default null, p_before_id uuid default null, p_limit integer default 20)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public._post_json(auth.uid(), q.id) order by q.created_at desc, q.id desc), '[]'::jsonb)
  from (
    select p.id, p.created_at from public.posts p
    where auth.uid() is not null
      and (p.author_id = auth.uid() or public._follows(auth.uid(), p.author_id) or public._friends(auth.uid(), p.author_id))
      and public._can_view_post(auth.uid(), p.author_id, p.audience, p.removed_at)
      and (p_before_at is null or (p.created_at, p.id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by p.created_at desc, p.id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) q
$$;

-- One person's posts, as the viewer may see them.
create function public.user_posts(p_user uuid, p_before_at timestamptz default null, p_before_id uuid default null, p_limit integer default 20)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public._post_json(auth.uid(), q.id) order by q.created_at desc, q.id desc), '[]'::jsonb)
  from (
    select p.id, p.created_at from public.posts p
    where p.author_id = p_user and public._can_view_post(auth.uid(), p.author_id, p.audience, p.removed_at)
      and (p_before_at is null or (p.created_at, p.id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by p.created_at desc, p.id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) q
$$;

-- A post with its comments (oldest first; the client nests replies under parent_id). Comments by people blocked
-- either way are left out; placeholders appear only while replies hang under them.
create function public.get_post(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public._post_json(auth.uid(), p_id) || jsonb_build_object('comments', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'parent_id', c.parent_id, 'body', c.body, 'deleted', c.deleted_at is not null,
      'helpful', c.helpful_at is not null, 'created_at', c.created_at,
      'mine', c.author_id = auth.uid() and c.deleted_at is null,
      'author', case when c.author_id is null or c.deleted_at is not null then null else jsonb_build_object(
        'id', u.id, 'username', u.username, 'display_name', u.display_name, 'avatar_path', u.avatar_path) end)
      order by c.created_at, c.id)
    from public.comments c left join public.profiles u on u.id = c.author_id
    where c.post_id = p_id
      and (c.author_id is null or not public._blocked(auth.uid(), c.author_id))
      and (c.deleted_at is null or exists (select 1 from public.comments r where r.parent_id = c.id))), '[]'::jsonb))
  where public._can_view_post_id(auth.uid(), p_id)
$$;

-- ───────────── Reports and moderation (existing functions, same signatures, extended) ─────────────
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

-- ───────────── Notifications (existing functions, same signatures, extended) ─────────────
create or replace function public._visible_notifications(p_user uuid)
returns setof public.notifications
language sql
stable
security definer
set search_path = ''
as $$
  select n.*
  from public.notifications n
  left join public.lifts l on l.id = n.lift_id
  where n.recipient_id = p_user
    and (n.actor_id is null or not public._blocked(p_user, n.actor_id))
    and (n.lift_id is null or (
      l.deleted_at is null and public._can_view_lift(p_user, l.id, l.user_id, l.visibility)
    ))
    and (n.group_id is null or public._member(n.group_id, p_user))
    -- Community: only while the post is still visible, and the comment still live.
    and (n.post_id is null or public._can_view_post_id(p_user, n.post_id))
    and (n.comment_id is null or exists (select 1 from public.comments c where c.id = n.comment_id and c.deleted_at is null))
$$;

create or replace function public.get_notifications(p_limit integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id, 'type', n.type, 'created_at', n.created_at, 'read_at', n.read_at,
    'actor', case when a.id is null then null else jsonb_build_object(
      'id', a.id, 'username', a.username, 'display_name', a.display_name, 'avatar_path', a.avatar_path) end,
    'group', case when g.id is null then null else jsonb_build_object('id', g.id, 'name', g.name) end,
    'gym', (select jsonb_build_object('id', gy.id, 'name', gy.name) from public.gyms gy where gy.id = n.gym_id),
    'achievement', (select jsonb_build_object('id', ac.id, 'name', ac.name, 'description', ac.description)
                    from public.achievements ac where n.type = 'achievement' and ac.id = n.detail),
    'exercise', case when e.id is null then null else jsonb_build_object(
      'id', e.id, 'name', e.name, 'ranking_method', e.ranking_method) end,
    'lift', case when l.id is null then null else jsonb_build_object(
      'id', l.id, 'entered_weight', l.entered_weight, 'entered_unit', l.entered_unit,
      'weight_kg', l.weight_kg, 'reps', l.reps, 'score', l.score, 'user_id', l.user_id) end,
    'detail', n.detail,
    'friendship_id', n.friendship_id,
    'friendship_pending', exists (select 1 from public.friendships f where f.id = n.friendship_id and f.status = 'pending'),
    'post_id', n.post_id,
    'comment_id', n.comment_id
  ) order by n.created_at desc), '[]'::jsonb)
  from (
    select * from public._visible_notifications(auth.uid())
    order by created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) n
  left join public.profiles a on a.id = n.actor_id
  left join public.groups g on g.id = n.group_id
  left join public.exercises e on e.id = n.exercise_id
  left join public.lifts l on l.id = n.lift_id
$$;

-- ───────────── Account deletion ─────────────
-- Called by deleteAccount before the account goes. Posts and follows go by cascade; this handles comments on other
-- people's posts: removed, or a content-free placeholder (no author, no text) where replies hang under them.
create function public.prepare_community_deletion()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  update public.comments c
  set body = null, deleted_at = coalesce(c.deleted_at, now()), helpful_at = null, author_id = null
  where c.author_id = v_uid and exists (select 1 from public.comments r where r.parent_id = c.id and r.author_id is distinct from v_uid);
  delete from public.comments where author_id = v_uid and parent_id is not null;
  delete from public.comments where author_id = v_uid;
end;
$$;

-- ───────────── Access ─────────────
revoke execute on function
  public._follows(uuid, uuid),
  public._can_view_post(uuid, uuid, public.post_audience, timestamptz),
  public._can_view_post_id(uuid, uuid),
  public.can_view_post(uuid, public.post_audience, timestamptz),
  public.can_view_post_id(uuid),
  public._block_drops_follows(),
  public._community_rate_limit(),
  public.follow_user(uuid),
  public.unfollow_user(uuid),
  public.remove_follower(uuid),
  public.my_followers(integer, integer),
  public.follow_state(uuid),
  public.create_post(uuid, text, text, public.post_audience, boolean, boolean),
  public.delete_post(uuid),
  public.add_comment(uuid, text, uuid),
  public._remove_comment(uuid),
  public.delete_comment(uuid),
  public.set_comment_helpful(uuid, boolean),
  public._post_json(uuid, uuid),
  public.community_feed(timestamptz, uuid, integer),
  public.following_feed(timestamptz, uuid, integer),
  public.user_posts(uuid, timestamptz, uuid, integer),
  public.get_post(uuid),
  public.prepare_community_deletion()
  from public, anon, authenticated;
grant execute on function
  public.can_view_post(uuid, public.post_audience, timestamptz),
  public.can_view_post_id(uuid),
  public.follow_user(uuid),
  public.unfollow_user(uuid),
  public.remove_follower(uuid),
  public.my_followers(integer, integer),
  public.follow_state(uuid),
  public.create_post(uuid, text, text, public.post_audience, boolean, boolean),
  public.delete_post(uuid),
  public.add_comment(uuid, text, uuid),
  public.delete_comment(uuid),
  public.set_comment_helpful(uuid, boolean),
  public.community_feed(timestamptz, uuid, integer),
  public.following_feed(timestamptz, uuid, integer),
  public.user_posts(uuid, timestamptz, uuid, integer),
  public.get_post(uuid),
  public.prepare_community_deletion()
  to authenticated;
