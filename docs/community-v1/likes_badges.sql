-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- SBLift Community — likes on posts, and verified accounts.
--
-- Needs push_activity.sql.
--   • A like is reached only through functions: you can like what you can see, and nobody can list who liked what.
--   • One notification per post, naming the latest person ("Sam and 4 others"). It becomes unread again at most once an
--     hour, so a popular post (or someone tapping on and off) can't fill the list. Never sent to phones.
--   • A verified badge is given by a moderator. Changing your name or username takes it away, so a verified account
--     can't turn into somebody else.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════

-- ───────────── Likes ─────────────
create table public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index post_likes_user_idx on public.post_likes (user_id, created_at desc);
alter table public.post_likes enable row level security;
revoke all on public.post_likes from anon, authenticated;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'friend_request', 'friend_accepted', 'passed', 'first_place', 'group_joined',
  'proof_requested', 'proof_response', 'proof_reviewed',
  'gym_record', 'monthly_champion', 'achievement',
  'new_follower', 'post_comment', 'comment_reply', 'comment_helpful', 'post_like'
));
create unique index notifications_one_like_idx on public.notifications (post_id) where type = 'post_like';

alter table public.user_settings add column notify_likes boolean not null default true;
grant update (notify_likes) on public.user_settings to authenticated;

-- How many people like it, leaving out anyone blocked either way (as the comment count does).
create function public._post_likes(p_viewer uuid, p_post uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from public.post_likes l where l.post_id = p_post and not public._blocked(p_viewer, l.user_id)
$$;

-- What you want, not a toggle: sending it twice is the same as once.
create function public.set_post_like(p_post uuid, p_like boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_post public.posts%rowtype;
  v_next uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_like is null then raise exception 'invalid_request'; end if;
  if not p_like then
    -- Always allowed, even once you can't see the post any more.
    delete from public.post_likes where post_id = p_post and user_id = v_uid;
    if found then
      select l.user_id into v_next from public.post_likes l join public.posts p on p.id = l.post_id
      where l.post_id = p_post and l.user_id <> p.author_id and not public._blocked(l.user_id, p.author_id)
      order by l.created_at desc, l.user_id limit 1;
      -- Name someone who still likes it. With nobody left the row stays, hidden, and remembers when it was last new.
      if v_next is not null then
        update public.notifications set actor_id = v_next where type = 'post_like' and post_id = p_post and actor_id = v_uid;
      end if;
    end if;
    return;
  end if;

  if not exists (select 1 from public.profiles where id = v_uid and username is not null) then raise exception 'onboarding_required'; end if;
  select * into v_post from public.posts where id = p_post;
  if v_post.id is null or v_post.removed_at is not null
     or not public._can_view_post(v_uid, v_post.author_id, v_post.audience, v_post.removed_at) then
    raise exception 'not_found';
  end if;
  if (select count(*) from public.post_likes where user_id = v_uid and created_at > now() - interval '1 hour') >= 300 then
    raise exception 'rate_limited';
  end if;
  insert into public.post_likes (post_id, user_id) values (p_post, v_uid) on conflict do nothing;
  if not found or v_post.author_id = v_uid
     or not coalesce((select s.notify_likes from public.user_settings s where s.user_id = v_post.author_id), true) then
    return;
  end if;
  insert into public.notifications as n (recipient_id, actor_id, type, post_id) values (v_post.author_id, v_uid, 'post_like', p_post)
  on conflict (post_id) where type = 'post_like' do update set
    actor_id = excluded.actor_id,
    read_at = case when n.created_at < now() - interval '1 hour' then null else n.read_at end,
    created_at = case when n.created_at < now() - interval '1 hour' then now() else n.created_at end;
end;
$$;

-- As in photos.sql, plus likes.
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
    'comment_count', n.live, 'helpful_count', n.helpful,
    'like_count', public._post_likes(p_viewer, p.id),
    'liked', exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = p_viewer))
  from public.posts p join public.profiles a on a.id = p.author_id
  cross join lateral (
    select count(*) as live, count(*) filter (where c.helpful_at is not null) as helpful
    from public.comments c
    where c.post_id = p.id and c.deleted_at is null
      and (c.author_id is null or not public._blocked(p_viewer, c.author_id))) n
  where p.id = p_post and public._can_view_post(p_viewer, p.author_id, p.audience, p.removed_at)
$$;

-- As in milestone1.sql, plus likes.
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
    -- Likes: only while the person named still likes it.
    and (n.type <> 'post_like' or exists (select 1 from public.post_likes k where k.post_id = n.post_id and k.user_id = n.actor_id))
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
    -- Your own like isn't one of the "others".
    'like_count', case when n.type = 'post_like' then public._post_likes(auth.uid(), n.post_id)
      - (select count(*) from public.post_likes k where k.post_id = n.post_id and k.user_id = auth.uid()) end,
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

-- ───────────── Verified accounts ─────────────
-- Not readable or writable in the app: the functions below are the only way.
alter table public.profiles add column verified_at timestamptz;
create index profiles_verified_idx on public.profiles (id) where verified_at is not null;

-- Everyone with the badge. A short list by design; the app loads it once and marks those people wherever they show.
create function public.verified_people()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(id), '{}') from public.profiles where verified_at is not null and auth.uid() is not null
$$;

create function public.mod_set_verified(p_user uuid, p_verified boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public._is_moderator(auth.uid()) then raise exception 'forbidden'; end if;
  update public.profiles set verified_at = case when p_verified then coalesce(verified_at, now()) end where id = p_user and username is not null;
  if not found then raise exception 'not_found'; end if;
end;
$$;

create function public._rename_drops_badge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.verified_at := null;
  return new;
end;
$$;
create trigger profiles_rename_drops_badge before update on public.profiles
  for each row when (old.verified_at is not null and (old.username is distinct from new.username
    -- The name people see: with none set it is the username, and saving Settings writes that down.
    or coalesce(old.display_name, old.username) is distinct from coalesce(new.display_name, new.username)))
  execute function public._rename_drops_badge();

-- ───────────── Access ─────────────
revoke execute on function
  public._post_likes(uuid, uuid), public.set_post_like(uuid, boolean), public._post_json(uuid, uuid),
  public._visible_notifications(uuid), public.get_notifications(integer),
  public.verified_people(), public.mod_set_verified(uuid, boolean), public._rename_drops_badge()
  from public, anon, authenticated;
grant execute on function
  public.set_post_like(uuid, boolean), public.get_notifications(integer), public.verified_people(), public.mod_set_verified(uuid, boolean)
  to authenticated;
