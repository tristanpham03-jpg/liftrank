-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- SBLift Community v1 — SCHEMA DRAFT (2026-12-19)
--
-- For Milestone 1, docs/community-v1/milestone1.sql SUPERSEDES the matching parts of this file (follows, posts,
-- comments, rules, feeds, reports, notifications, deletion). This file remains the draft for later milestones.
--
-- NOT A MIGRATION. Never executed, not parsed by Postgres, not applied anywhere. It lives in docs/ on purpose:
-- `supabase db push` applies every file in supabase/migrations/, so a draft there could reach production.
-- When approved it is split into three migrations (see docs/community-v1/design.md → Sequence):
--   A  follows, posts, comments, profile context, access rules, feeds, reports, notifications, deletion
--   B  post media (photos, then video) on R2, shared storage quota
--   C  Find people (opt-in discovery by listed gym or broad area)
-- and run first against a STAGING Supabase project with rolled-back SQL tests and the security probe.
--
-- Conventions kept from the existing schema: RLS on every table; users never write tables directly (RPCs only);
-- every SECURITY DEFINER function has `set search_path = ''` and uses auth.uid() (no trusted user-id arguments,
-- except service-role-only functions); execute is revoked from everyone and granted explicitly at the end.
-- Lifts are only ever shown through public._can_view_lift (CLAUDE.md), so lift attachments are references.
--
-- MARKERS (grep before promoting anything):
--   UNFINISHED(access)  access-control logic not written yet. A migration containing one must not be promoted.
--   UNFINISHED(mod)     moderation logic not written yet. Same rule.
--   UNFINISHED          other missing bodies (signatures only).
--   UNVERIFIED(perf)    a performance assumption to measure on staging before launch.
-- Promotion rule: a section moves into supabase/migrations/ only with zero UNFINISHED markers, its SQL tests and
-- security-probe cases passing on staging, and the owner's approval to apply it.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════


-- ═══════════════════════════════ MIGRATION A: community core ═══════════════════════════════

-- Who may see a post. Community = any signed-in user (same reach as a 'public' lift).
-- Followers = open, one-way followers of a public profile, PLUS approved friends. Friends = approved friends only.
create type public.post_audience as enum ('community', 'followers', 'friends');

-- ───────────── Follows (open, one-way, public profiles only) ─────────────
-- A follow counts only while the followee's profile is public. Switching to friends-only or private keeps the
-- rows but makes them DORMANT: they grant nothing (see _follows) and nobody new can follow. Switching back to
-- public reactivates them. The owner can remove any follower at any time, dormant or not.
create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index follows_followee_idx on public.follows (followee_id, created_at desc);

-- ───────────── Posts ─────────────
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  -- Client-generated; a retried or double-tapped Publish creates one post.
  client_id uuid not null,
  body text check (body is null or char_length(body) between 1 and 2000),
  -- Optional. null = sharing; any value = feedback welcome, with that focus.
  feedback_category text check (feedback_category in ('form_check', 'physique', 'question')),
  audience public.post_audience not null,
  comments_enabled boolean not null default true,
  -- Set by create_post from the attached media; null = text only.
  media_kind text check (media_kind in ('photos', 'video')),
  created_at timestamptz not null default now(),
  -- Moderator removal: body and media are cleared, the row stays as a tombstone for the report record.
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  unique (author_id, client_id),
  check (removed_at is not null or body is not null or media_kind is not null)
);
create index posts_author_idx on public.posts (author_id, created_at desc, id desc);
create index posts_community_idx on public.posts (created_at desc, id desc) where audience = 'community' and removed_at is null;

-- ───────────── Attachments (optional, secondary) ─────────────
-- 'lift': a REFERENCE to the lift. Submitted lift values are immutable, so nothing is copied; viewers see it only
--         while public._can_view_lift allows them and the lift isn't deleted (otherwise "This lift isn't available").
-- 'workout': a SNAPSHOT of exercises the author picked from one of their completed workouts, built on the server
--         from their own rows at share time. Training data has no visibility system, so no live link is kept:
--         editing or deleting the workout later doesn't change the post.
-- New kinds (e.g. 'split', 'progress') can be added to the check later without touching existing rows.
create table public.post_attachments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  position smallint not null check (position between 0 and 3),
  kind text not null check (kind in ('lift', 'workout')),
  lift_id uuid references public.lifts (id) on delete set null,
  snapshot jsonb check (snapshot is null or pg_column_size(snapshot) < 32768),
  check (kind <> 'workout' or (snapshot is not null and lift_id is null)),
  check (kind <> 'lift' or snapshot is null),
  unique (post_id, position)
);
create index post_attachments_lift_idx on public.post_attachments (lift_id) where lift_id is not null;

-- ───────────── Comments (one level of replies) ─────────────
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  -- null only on a placeholder left by prepare_community_deletion (replies hang under it). CASCADE is the backstop:
  -- if that step is skipped (RPC error, admin-side delete), the author's comments still go with the account.
  author_id uuid references public.profiles (id) on delete cascade,
  parent_id uuid references public.comments (id) on delete cascade,
  body text check (body is null or char_length(body) between 1 and 1000),
  -- Marked by the post's author only: "this helped".
  helpful_at timestamptz,
  created_at timestamptz not null default now(),
  -- Deleted (by its author, their account deletion, or a moderator) but kept because replies hang under it:
  -- body is null and the UI shows "Deleted comment". Without replies the row is removed instead.
  deleted_at timestamptz,
  check ((deleted_at is null) = (body is not null))
);
create index comments_post_idx on public.comments (post_id, created_at);
create index comments_author_idx on public.comments (author_id, created_at desc) where author_id is not null;

-- ───────────── Profile training context ─────────────
-- What a profile shows besides posts. Each piece has its own audience; null = not shown to anyone else.
-- The split shown is the person's ACTIVE split, live (day names and exercise names, never weights).
create table public.profile_context (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  goals text check (goals is null or char_length(goals) between 1 and 200),
  goals_audience public.post_audience,
  split_audience public.post_audience,
  updated_at timestamptz not null default now()
);

-- ───────────── Existing tables, extended ─────────────
alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('lift', 'profile', 'group', 'post', 'comment'));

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
-- (Column-level update grants for these two, as for the other notify_* columns.)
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

-- The one rule for posts (and, through them, comments, media and attachments). Mirrors _can_view_lift.
create function public._can_view_post(p_viewer uuid, p_author uuid, p_audience public.post_audience, p_removed_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_viewer is null then false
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

-- Policy wrappers (the pattern of can_view_lift / is_blocked_with_me): auth.uid() inside, granted to authenticated,
-- so the internal helpers above stay ungranted.
create function public.can_view_post(p_author uuid, p_audience public.post_audience, p_removed_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public._can_view_post(auth.uid(), p_author, p_audience, p_removed_at)
$$;

create function public.can_view_post_id(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public._can_view_post_id(auth.uid(), p_post)
$$;

-- ───────────── RLS ─────────────
alter table public.follows enable row level security;
alter table public.posts enable row level security;
alter table public.post_attachments enable row level security;
alter table public.comments enable row level security;
alter table public.profile_context enable row level security;
revoke all on public.follows, public.posts, public.post_attachments, public.comments, public.profile_context
  from anon, authenticated;
-- Reads: posts and comments follow the rule (so a future realtime feed can rely on RLS); attachments and
-- profile context are served only through functions, because lift attachments need _can_view_lift per viewer.
grant select on public.follows, public.posts, public.comments to authenticated;
create policy follows_own on public.follows for select to authenticated
  using (follower_id = auth.uid() or followee_id = auth.uid());
create policy posts_visible on public.posts for select to authenticated
  using (public.can_view_post(author_id, audience, removed_at));
create policy comments_visible on public.comments for select to authenticated
  using (public.can_view_post_id(post_id)
         and (author_id is null or not public.is_blocked_with_me(author_id)));

-- ───────────── Housekeeping triggers ─────────────
-- A block ends follows in both directions.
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

-- (No trigger on profile_visibility: follows go dormant instead of being deleted; _follows checks it live.)

-- Rate limits (same style as lifts_rate_limit). Accounts younger than a day get tighter limits.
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
    select created_at > now() - interval '24 hours' into v_new from public.profiles where id = new.author_id;
    select count(*) into v_n from public.posts where author_id = new.author_id and created_at > now() - interval '24 hours';
    if v_n >= case when v_new then 3 else 20 end then raise exception 'rate_limited'; end if;
  elsif tg_table_name = 'comments' then
    select created_at > now() - interval '24 hours' into v_new from public.profiles where id = new.author_id;
    select count(*) into v_n from public.comments where author_id = new.author_id and created_at > now() - interval '1 hour';
    if v_n >= case when v_new then 10 else 60 end then raise exception 'rate_limited'; end if;
  elsif tg_table_name = 'follows' then
    select count(*) into v_n from public.follows where follower_id = new.follower_id and created_at > now() - interval '24 hours';
    if v_n >= 200 then raise exception 'rate_limited'; end if;
  end if;
  return new;
end;
$$;
create trigger posts_rate_limit before insert on public.posts for each row execute function public._community_rate_limit();
create trigger comments_rate_limit before insert on public.comments for each row execute function public._community_rate_limit();
create trigger follows_rate_limit before insert on public.follows for each row execute function public._community_rate_limit();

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
  -- Blocked, missing and non-public profiles all answer the same.
  if public._blocked(v_uid, p_user)
     or not exists (select 1 from public.profiles where id = p_user and profile_visibility = 'public' and username is not null) then
    raise exception 'not_found';
  end if;
  insert into public.follows (follower_id, followee_id) values (v_uid, p_user) on conflict do nothing;
  if found then
    select coalesce(s.notify_follows, true) into v_notify from public.user_settings s where s.user_id = p_user;
    -- At most one follow notification per pair per day (follow/unfollow loops don't spam).
    if coalesce(v_notify, true) and not exists (
      select 1 from public.notifications where recipient_id = p_user and actor_id = v_uid and type = 'new_follower'
        and created_at > now() - interval '24 hours') then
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
as $$
  delete from public.follows where follower_id = auth.uid() and followee_id = p_user
$$;

-- A follower can be removed by the person they follow (works on dormant follows too).
create function public.remove_follower(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.follows where follower_id = p_user and followee_id = auth.uid()
$$;

-- my_followers() → [{user, since, active}] for the owner; active = false while their own profile isn't public.
-- UNFINISHED (list function; no access-control decision left in it: owner-only by auth.uid()).

-- ───────────── Create and delete posts ─────────────
-- p_media: ids from begin_post_media (Migration B; pass '{}' until then).
-- p_lifts: up to 2 of the caller's own non-private, not-deleted lifts.
-- p_workout: {"session_id": uuid, "exercise_ids": [uuid, …]} from the caller's completed workout, or null.
-- p_confirm_broad: required for a physique post going beyond Friends (the explicit choice before broader sharing).
create function public.create_post(
  p_client_id uuid, p_body text, p_category text, p_audience public.post_audience,
  p_media uuid[] default '{}', p_lifts uuid[] default '{}', p_workout jsonb default null,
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
  v_pos smallint := 0;
  v_lift uuid;
  v_session uuid;
  v_exercises uuid[];
  v_snapshot jsonb;
  v_media_kind text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_client_id is null or p_audience is null then raise exception 'invalid_request'; end if;
  -- A retried Publish returns the post it already made.
  select id into v_id from public.posts where author_id = v_uid and client_id = p_client_id;
  if v_id is not null then return v_id; end if;

  if p_category is not null and p_category not in ('form_check', 'physique', 'question') then raise exception 'invalid_request'; end if;
  if p_category = 'physique' and p_audience <> 'friends' and not coalesce(p_confirm_broad, false) then
    raise exception 'confirm_audience';
  end if;
  if cardinality(coalesce(p_lifts, '{}')) > 2 or cardinality(coalesce(p_media, '{}')) > 4 then raise exception 'invalid_request'; end if;

  -- Media (Migration B): the caller's own finished uploads. post_media doesn't exist until Migration B, so the
  -- Milestone 1 version of create_post has no p_media parameter and no media branch; B adds them back., not yet on a post; either up to 4 photos or 1 video.
  if cardinality(coalesce(p_media, '{}')) > 0 then
    select case when bool_and(kind = 'image') then 'photos' when count(*) = 1 and bool_and(kind = 'video') then 'video' end
    into v_media_kind
    from public.post_media
    where id = any (p_media) and owner_id = v_uid and status = 'ready' and post_id is null;
    if v_media_kind is null
       or (select count(*) from public.post_media where id = any (p_media) and owner_id = v_uid and status = 'ready' and post_id is null)
          <> cardinality(p_media) then
      raise exception 'media_not_ready';
    end if;
  end if;
  if v_body is null and v_media_kind is null then raise exception 'post_empty'; end if;

  insert into public.posts (author_id, client_id, body, feedback_category, audience, comments_enabled, media_kind)
  values (v_uid, p_client_id, v_body, p_category, p_audience, coalesce(p_comments_enabled, true), v_media_kind)
  returning id into v_id;

  if v_media_kind is not null then
    update public.post_media m set post_id = v_id, position = array_position(p_media, m.id) - 1
    where m.id = any (p_media) and m.owner_id = v_uid;
  end if;

  -- Lift references. Private lifts are refused: nobody else could ever see them.
  foreach v_lift in array coalesce(p_lifts, '{}') loop
    if not exists (select 1 from public.lifts where id = v_lift and user_id = v_uid and deleted_at is null and visibility <> 'private') then
      raise exception 'lift_not_shareable';
    end if;
    insert into public.post_attachments (post_id, position, kind, lift_id) values (v_id, v_pos, 'lift', v_lift);
    v_pos := v_pos + 1;
  end loop;

  -- Workout snapshot, built here from the caller's own saved sets (never from client-sent numbers).
  if p_workout is not null then
    v_session := (p_workout ->> 'session_id')::uuid;
    select array_agg(value::uuid) into v_exercises from jsonb_array_elements_text(p_workout -> 'exercise_ids');
    if not exists (select 1 from public.training_sessions where id = v_session and user_id = v_uid and status = 'completed')
       or coalesce(cardinality(v_exercises), 0) = 0 or cardinality(v_exercises) > 30 then
      raise exception 'workout_not_shareable';
    end if;
    select jsonb_build_object(
      'day_name', s.day_name, 'local_date', s.local_date,
      'exercises', coalesce((
        select jsonb_agg(jsonb_build_object(
          'exercise_id', e.id, 'name', e.name,
          'sets', (select jsonb_agg(jsonb_build_object(
                     'set_number', t.set_number, 'side', t.side, 'type', t.set_type, 'reps', t.reps, 'rir', t.rir,
                     'weight_kg', t.weight_kg, 'entered_weight', t.entered_weight, 'entered_unit', t.entered_unit)
                   order by t.set_number, t.side)
                   from public.training_sets t where t.session_id = s.id and t.exercise_id = e.id))
          order by array_position(v_exercises, e.id))
        from public.exercises e
        where e.id = any (v_exercises)
          and exists (select 1 from public.training_sets t where t.session_id = s.id and t.exercise_id = e.id)), '[]'::jsonb))
    into v_snapshot
    from public.training_sessions s where s.id = v_session;
    insert into public.post_attachments (post_id, position, kind, snapshot) values (v_id, v_pos, 'workout', v_snapshot);
  end if;
  return v_id;
end;
$$;

-- Author deletes: the row goes; comments, attachments and notifications cascade; media rows cascade and their
-- files are queued for removal from R2 (Migration B trigger).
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
  v_type text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_body is null or char_length(v_body) > 1000 then raise exception 'invalid_request'; end if;
  select * into v_post from public.posts where id = p_post;
  if v_post.id is null or not public._can_view_post(v_uid, v_post.author_id, v_post.audience, v_post.removed_at) then
    raise exception 'not_found';
  end if;
  if not v_post.comments_enabled then raise exception 'comments_off'; end if;
  if p_parent is not null then
    select * into v_parent from public.comments where id = p_parent and post_id = p_post;
    -- One level only; no replies to deleted comments or to people you've blocked / who blocked you.
    if v_parent.id is null or v_parent.parent_id is not null or v_parent.deleted_at is not null
       or (v_parent.author_id is not null and public._blocked(v_uid, v_parent.author_id)) then
      raise exception 'not_found';
    end if;
  end if;
  insert into public.comments (post_id, author_id, parent_id, body) values (p_post, v_uid, p_parent, v_body) returning id into v_id;

  -- Notify the post author (comment) or the parent's author (reply), never yourself.
  v_to := coalesce(v_parent.author_id, v_post.author_id);
  v_type := case when p_parent is null then 'post_comment' else 'comment_reply' end;
  if v_to <> v_uid and coalesce((select notify_comments from public.user_settings where user_id = v_to), true) then
    insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id) values (v_to, v_uid, v_type, p_post, v_id);
  end if;
  return v_id;
end;
$$;

-- The comment's author deletes it. With replies under it: a placeholder; without: removed.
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
  if exists (select 1 from public.comments where parent_id = p_id) then
    update public.comments set body = null, deleted_at = now(), helpful_at = null where id = p_id;
  else
    delete from public.comments where id = p_id;
  end if;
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
  where c.id = p_id and p.author_id = v_uid and c.deleted_at is null;
  if v_c.id is null then raise exception 'not_found'; end if;
  update public.comments set helpful_at = case when p_helpful then coalesce(helpful_at, now()) end where id = p_id;
  if p_helpful and v_c.helpful_at is null and v_c.author_id is not null and v_c.author_id <> v_uid
     and coalesce((select notify_comments from public.user_settings where user_id = v_c.author_id), true) then
    insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id)
    values (v_c.author_id, v_uid, 'comment_helpful', v_c.post_id, p_id);
  end if;
end;
$$;

-- ───────────── Reading: one post as the viewer may see it ─────────────
-- Media come back as ids only; the server signs short-lived URLs from post_media_for_viewer (Migration B).
create function public._post_json(p_viewer uuid, p_post uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'body', p.body, 'category', p.feedback_category, 'audience', p.audience,
    'comments_enabled', p.comments_enabled, 'created_at', p.created_at, 'media_kind', p.media_kind,
    'removed', p.removed_at is not null,
    'author', jsonb_build_object('id', a.id, 'username', a.username, 'display_name', a.display_name, 'avatar_path', a.avatar_path),
    'comment_count', (select count(*) from public.comments c where c.post_id = p.id and c.deleted_at is null
                        and (c.author_id is null or not public._blocked(p_viewer, c.author_id))),
    'attachments', coalesce((
      select jsonb_agg(case
        when t.kind = 'workout' then jsonb_build_object('kind', 'workout', 'snapshot', t.snapshot)
        -- A lift shows only while the viewer may see it under the lift's own rule; immutable values, read live.
        when l.id is not null and l.deleted_at is null and public._can_view_lift(p_viewer, l.id, l.user_id, l.visibility)
          then jsonb_build_object('kind', 'lift', 'lift_id', l.id, 'exercise_id', l.exercise_id,
                 'entered_weight', l.entered_weight, 'entered_unit', l.entered_unit, 'weight_kg', l.weight_kg,
                 'reps', l.reps, 'performed_at', l.performed_at, 'verification_status', l.verification_status)
        else jsonb_build_object('kind', 'lift', 'unavailable', true)
      end order by t.position)
      from public.post_attachments t left join public.lifts l on l.id = t.lift_id
      where t.post_id = p.id), '[]'::jsonb)
  )
  from public.posts p join public.profiles a on a.id = p.author_id
  where p.id = p_post and public._can_view_post(p_viewer, p.author_id, p.audience, p.removed_at)
$$;

-- Feeds: newest first, keyset-paginated on (created_at, id). p_before_* null = first page.
-- UNVERIFIED(perf): _post_json runs per row (comment count, attachments, _can_view_lift per lift); the community
-- feed filters blocks per row; following_feed's OR of self / _follows / _friends likely can't use one index.
-- Expected fine at beta size (hundreds of users); measure with EXPLAIN ANALYZE on staging with seeded volume.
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
      and (p_before_at is null or (p.created_at, p.id) < (p_before_at, p_before_id))
    order by p.created_at desc, p.id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) q
$$;

-- Following: people you follow, your friends, and you — every audience they let you see.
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
      and (p.author_id = auth.uid()
           or public._follows(auth.uid(), p.author_id)
           or public._friends(auth.uid(), p.author_id))
      and public._can_view_post(auth.uid(), p.author_id, p.audience, p.removed_at)
      and (p_before_at is null or (p.created_at, p.id) < (p_before_at, p_before_id))
    order by p.created_at desc, p.id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) q
$$;

-- One person's posts, as the viewer may see them. Profile visibility still applies to the profile page itself.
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
      and (p_before_at is null or (p.created_at, p.id) < (p_before_at, p_before_id))
    order by p.created_at desc, p.id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) q
$$;

-- A post with its comments. Comments by people blocked either way are left out; placeholders show only with replies.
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
      'author', case when c.author_id is null or c.deleted_at is not null then null else
        (select jsonb_build_object('id', u.id, 'username', u.username, 'display_name', u.display_name, 'avatar_path', u.avatar_path)
         from public.profiles u where u.id = c.author_id) end)
      order by c.created_at)
    from public.comments c
    where c.post_id = p_id
      and (c.author_id is null or not public._blocked(auth.uid(), c.author_id))
      and (c.deleted_at is null or exists (select 1 from public.comments r where r.parent_id = c.id))), '[]'::jsonb))
  where public._can_view_post_id(auth.uid(), p_id)
$$;

-- ───────────── Profile context ─────────────
create function public.set_profile_context(p_goals text, p_goals_audience public.post_audience, p_split_audience public.post_audience)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_goals text := nullif(btrim(coalesce(p_goals, '')), '');
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if char_length(coalesce(v_goals, '')) > 200 then raise exception 'invalid_request'; end if;
  insert into public.profile_context (user_id, goals, goals_audience, split_audience, updated_at)
  values (v_uid, v_goals, p_goals_audience, p_split_audience, now())
  on conflict (user_id) do update set goals = excluded.goals, goals_audience = excluded.goals_audience,
    split_audience = excluded.split_audience, updated_at = now();
end;
$$;

-- What the viewer may see of someone's goals and active split (names only).
-- ASSUMPTION to check in implementation: training_splits has an "active" marker and days/exercises are ordered.
create function public.get_profile_context(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'goals', case when public._can_view_post(auth.uid(), x.user_id, x.goals_audience, null) then x.goals end,
    'split', case when x.split_audience is not null and public._can_view_post(auth.uid(), x.user_id, x.split_audience, null)
      then null /* UNFINISHED(access): the active split (training_splits.is_active) → days by position → exercise names
                   by training_day_exercises.position; names only, never weights, set counts or history.
                   Must also respect profile_visibility for the profile page itself. */ end)
  from public.profile_context x
  where x.user_id = p_user and (x.goals_audience is not null or x.split_audience is not null)
$$;

-- ───────────── Reports and moderation (replaced bodies, same signatures → grants kept) ─────────────
-- UNFINISHED(mod) + UNFINISHED(access): the three bodies below are described, not written. submit_report decides
-- who may report what (an access check), so Migration A can't be promoted until they're written and probe-tested.
-- submit_report: as today, plus
--     when 'post'    then a post the reporter can view and didn't write
--     when 'comment' then a live comment on a post the reporter can view, not their own
-- mod_reports: render post/comment targets (body, author, media count) for the queue.
-- mod_resolve_reports: new actions
--     'remove_post'    → delete its post_media rows (files queued), delete attachments, body = null,
--                         removed_at = now(), removed_by = moderator. The tombstone keeps the report trail.
--     'remove_comment' → as delete_comment, but by a moderator.
-- (Full bodies are written in Migration A itself; they are mechanical extensions of 20261011001100.)

-- ───────────── Account deletion ─────────────
-- Called by deleteAccount (server action) before prepare_account_deletion. Posts, follows, profile context and
-- attachments go by FK cascade when the profile goes; this handles comments ON OTHER PEOPLE'S POSTS:
-- removed outright, or turned into a content-free placeholder where replies hang under them.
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
  update public.comments c set body = null, deleted_at = coalesce(c.deleted_at, now()), helpful_at = null, author_id = null
  where c.author_id = v_uid and exists (select 1 from public.comments r where r.parent_id = c.id);
  delete from public.comments where author_id = v_uid;
end;
$$;


-- ═══════════════════════════════ MIGRATION B: post media (R2) ═══════════════════════════════
-- Same bucket as personal recordings, new key prefix "pm/". Same reservation → upload → server-verified
-- finalize flow as begin_recording / finalize_recording. Photos are resized and re-encoded on the device
-- (which strips EXIF, including GPS) and uploaded with a small thumbnail; a video gets a poster frame.

create table public.post_media (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  -- null while it's only in the composer; set when the post is published.
  post_id uuid references public.posts (id) on delete cascade,
  position smallint check (position is null or position between 0 and 3),
  kind text not null check (kind in ('image', 'video')),
  object_key text not null unique check (object_key ~ '^pm/[0-9a-f]{32}\.(jpg|webp|mp4|mov|webm)$'),
  thumb_key text unique check (thumb_key is null or thumb_key ~ '^pm/[0-9a-f]{32}t\.(jpg|webp)$'),
  mime text not null check (mime in ('image/jpeg', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm')),
  status text not null default 'pending' check (status in ('pending', 'ready')),
  reserved_bytes bigint not null check (reserved_bytes between 1 and 104857600),
  bytes bigint check (bytes is null or bytes between 1 and 104857600),
  width integer check (width is null or width between 1 and 8192),
  height integer check (height is null or height between 1 and 8192),
  duration_s numeric(6, 2) check (duration_s is null or (duration_s > 0 and duration_s <= 90.5)),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check ((kind = 'image') = (mime like 'image/%')),
  check (kind <> 'video' or status <> 'ready' or duration_s is not null)
);
create index post_media_post_idx on public.post_media (post_id, position) where post_id is not null;
create index post_media_owner_idx on public.post_media (owner_id, status);
alter table public.post_media enable row level security;
revoke all on public.post_media from anon, authenticated;   -- functions only; keys are never selected directly

-- Every media row that goes away (post deleted, moderator removal, composer abandoned, account deleted)
-- queues its files; the existing daily job removes them from R2 (after the 20-minute upload-URL margin).
create function public._queue_post_media_objects()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.recording_object_deletions (object_key) values (old.object_key) on conflict do nothing;
  if old.thumb_key is not null then
    insert into public.recording_object_deletions (object_key) values (old.thumb_key) on conflict do nothing;
  end if;
  return old;
end;
$$;
create trigger post_media_queue_objects after delete on public.post_media
  for each row execute function public._queue_post_media_objects();

-- UNDECIDED (owner): one OPTION for the quota — post media counting toward the same storage plan as recordings
-- (Free 250 MB today). The alternative is a separate allowance. Not promoted until decided.
-- Replaces _recording_usage (same signature, so begin_recording picks it up unchanged).
create or replace function public._recording_usage(p_uid uuid)
returns table (used_bytes bigint, reserved_bytes bigint, ready_count integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (coalesce((select sum(bytes) from public.personal_recordings where user_id = p_uid and status = 'ready'), 0)
     + coalesce((select sum(bytes) from public.post_media where owner_id = p_uid and status = 'ready'), 0))::bigint,
    (coalesce((select sum(reserved_bytes) from public.personal_recordings
               where user_id = p_uid and status = 'pending' and expires_at > now()), 0)
     + coalesce((select sum(reserved_bytes) from public.post_media
                 where owner_id = p_uid and status = 'pending' and expires_at > now()), 0))::bigint,
    (select count(*) from public.personal_recordings where user_id = p_uid and status = 'ready')::integer
$$;

-- UNFINISHED(access): the functions below are signatures and rules only.
-- begin_post_media(p_kind, p_mime, p_bytes [file + thumbnail], p_seconds, p_width, p_height) → {id, object_key, thumb_key}
--   Locks video_storage_accounts like begin_recording; drops lapsed reservations; limits: images ≤ 4 MB each,
--   videos ≤ 100 MB / 90 s (the recording limits), ≤ 8 pending, ≤ 40 per day; storage_full against the quota.
--   VIDEO QUOTA IS UNDECIDED (owner): shared with recordings (the _recording_usage replacement above) or a separate
--   allowance. Don't promote the _recording_usage replacement until that's decided.
-- finalize_post_media(p_user_id, p_id, p_bytes, p_seconds) — SERVICE ROLE ONLY, after the server read the stored
--   object's real size, type (magic bytes) and, for video, duration (lib/recordings/video-probe.ts).
-- discard_post_media(p_id) — the owner drops an unpublished upload (row deleted → files queued).
-- post_media_for_viewer(p_posts uuid[]) → rows {post_id, id, kind, mime, object_key, thumb_key, width, height, duration_s}
--   only for posts where _can_view_post holds for auth.uid(). Called by server code, which signs GET URLs
--   (PLAYBACK_URL_SECONDS = 10 min today). Keys alone are useless: the bucket refuses unsigned reads.
-- my_post_media_keys() → the caller's keys, for deleteAccount's immediate R2 removal (the queue is the backstop).
-- post_media_maintenance: lapsed pending rows (expires_at passed, no post) are deleted by recording_maintenance.


-- ═══════════════════════════════ MIGRATION C: Find people ═══════════════════════════════
-- Opt-in, off by default, separate from username search (search_users is unchanged and doesn't depend on it).
-- No device location: only gyms the person lists (approved gyms, whose coordinates already exist) and a broad
-- area they type. Results never include coordinates or exact distances, only "same gym" / "within 5 | 10 | 25 mi".
-- BROWSING needs no listing: anyone signed in picks a gym (any approved gym) or an area and sees who LISTED
-- themselves there. Publishing your own discovery profile is a separate, explicit opt-in.
-- Why browsing isn't a location leak: a listed person's card shows the gym or area they chose to show; distance
-- buckets are measured from the SEARCHED gym to their LISTED gym, so repeating searches from different gyms reveals
-- nothing beyond the gym already on the card — which holds only because every gym or distance match shows the
-- listed gym it matched (gym_name is required for those matches below). Area-only listings never appear in distance results (no coordinates).

create table public.discovery_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  listed boolean not null default false,
  area_city text check (area_city is null or char_length(btrim(area_city)) between 2 and 100),
  area_region text check (area_region is null or char_length(area_region) <= 100),
  area_country text check (area_country is null or char_length(area_country) <= 100),
  -- Normalized like _gym_key: "San José, CA" and "san jose ca" match.
  area_key text,
  interests text[] not null default '{}' check (cardinality(interests) <= 5
    and interests <@ array['hypertrophy', 'strength', 'physique', 'powerlifting', 'form_feedback']),  -- placeholder list
  partner_open boolean not null default false,
  partner_note text check (partner_note is null or char_length(partner_note) between 1 and 120),
  updated_at timestamptz not null default now()
);
-- "Listed needs at least one gym or an area" spans two tables, so set_discovery enforces it.

create table public.discovery_gyms (
  user_id uuid not null references public.profiles (id) on delete cascade,
  gym_id uuid not null references public.gyms (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, gym_id)
);
create index discovery_gyms_gym_idx on public.discovery_gyms (gym_id);
alter table public.discovery_profiles enable row level security;
alter table public.discovery_gyms enable row level security;
revoke all on public.discovery_profiles, public.discovery_gyms from anon, authenticated;
grant select on public.discovery_profiles, public.discovery_gyms to authenticated;
create policy discovery_profiles_own on public.discovery_profiles for select to authenticated using (user_id = auth.uid());
create policy discovery_gyms_own on public.discovery_gyms for select to authenticated using (user_id = auth.uid());

-- UNFINISHED(access): the functions below are signatures and rules only.
-- set_discovery(p_listed, p_gym_ids uuid[] ≤ 3 approved gyms, p_city, p_region, p_country, p_interests, p_partner_open, p_note)
--   Listing needs at least one gym or an area. Turning listing off removes the person from results at once
--   (rows kept so they can switch back on).
-- leave_discovery() — deletes both rows.
-- discover_people(p_gym uuid | null, p_city/p_region/p_country | null, p_miles 0 | 5 | 10 | 25, p_interest text,
--                 p_partner_only boolean, p_offset integer) → [{username, display_name, avatar_path, interests,
--                 partner_open, partner_note, match: 'same_gym' | 'within_5' | 'within_10' | 'within_25' | 'same_area',
--                 gym_name (REQUIRED for same_gym / within_*: the matched listed gym), area_label (for same_area)}]
--   Exactly one origin: a chosen approved gym (0 = that gym only, else the distance bucket to candidates' listed gyms
--   via public._miles) or an area (same area_key). The caller does NOT need to be listed. Excludes self, blocked
--   either way, unlisted people and accounts without a username. Rate-limited per caller (e.g. 60 searches an hour)
--   to deter scraping — UNFINISHED: needs a small counter table or reuse of an existing throttle. Profile visibility is respected in what the card links to (a private profile shows no profile page, but
--   its owner chose to be listed, so the card and "Add friend" appear; "Follow" only for public profiles).
--   Ordered: same gym, then nearest bucket, then most recently updated; pages of 30.


-- ═══════════════════════════════ ACCESS (each migration's own block) ═══════════════════════════════
-- revoke execute on every new function from public, anon, authenticated; then:
-- grant execute to authenticated:
--   follow_user, unfollow_user, remove_follower, create_post, delete_post, add_comment, delete_comment,
--   set_comment_helpful, community_feed, following_feed, user_posts, get_post, set_profile_context,
--   get_profile_context, prepare_community_deletion, can_view_post, can_view_post_id (RLS policy wrappers),
--   begin_post_media, discard_post_media, post_media_for_viewer, my_post_media_keys,
--   set_discovery, leave_discovery, discover_people
-- grant execute to service_role only: finalize_post_media
-- internal (no grant): _follows, _can_view_post, _can_view_post_id, _post_json, _block_drops_follows,
--   _community_rate_limit, _queue_post_media_objects, _area_key
-- Policies call only the granted wrappers can_view_post / can_view_post_id / is_blocked_with_me (existing), which
-- call the ungranted internal helpers as SECURITY DEFINER — the same arrangement as can_view_lift today.
