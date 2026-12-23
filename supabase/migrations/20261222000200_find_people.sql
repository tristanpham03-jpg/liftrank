-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- SBLift Community — finding people: search, suggestions, your followers and who you follow.
--
-- Needs milestone1.sql. Adds one setting and read-only functions; changes nothing that exists.
--   • find_people: like search_users (which stays, for Friends), plus names by any word, and what a Follow button needs.
--   • suggested_people: people with a PUBLIC profile who have posted to Community and haven't turned it off.
--   • my_follow_list: YOUR followers, or who YOU follow. Nobody else's lists can be read.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════

-- On by default (owner's decision, 2026-12-22): only public profiles that post to everyone are ever suggested.
alter table public.user_settings add column suggest_me boolean not null default true;
grant update (suggest_me) on public.user_settings to authenticated;

-- One person in a list, as the viewer may see them. Bio and follower count only for public profiles.
create function public._person_card(p_viewer uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_path', p.avatar_path,
    'bio', case when p.profile_visibility = 'public' then p.bio end,
    'followers', case when p.profile_visibility = 'public'
      then (select count(*) from public.follows f where f.followee_id = p.id) end,
    'following', exists (select 1 from public.follows f where f.follower_id = p_viewer and f.followee_id = p.id),
    'can_follow', p.id <> p_viewer and p.profile_visibility = 'public',
    'relationship', public._relationship(p_viewer, p.id))
  from public.profiles p
  where p.id = p_user and p.username is not null
$$;

-- By the start of a username, or the start of any word in a name. An exact username comes first.
create function public.find_people(p_query text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with q as (select ltrim(lower(btrim(coalesce(p_query, ''))), '@') as t)
  select coalesce(jsonb_agg(public._person_card(auth.uid(), x.id) order by x.exact desc, x.starts desc, x.username), '[]'::jsonb)
  from (
    select p.id, p.username, p.username = q.t as exact, starts_with(p.username, q.t) as starts
    from public.profiles p cross join q
    where auth.uid() is not null
      and char_length(q.t) between 2 and 40
      and p.username is not null
      and p.id <> auth.uid()
      and not public._blocked(auth.uid(), p.id)
      and (starts_with(p.username, q.t)
        or strpos(' ' || lower(coalesce(p.display_name, '')), ' ' || q.t) > 0)
    order by exact desc, starts desc, p.username
    limit 20
  ) x
$$;

-- People worth a look: who is followed most, then who posted last. Mutual friends are never mentioned (that would
-- reveal who knows whom). Someone with a post removed by a moderator in the last 90 days waits it out.
create function public.suggested_people(p_limit integer default 20)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public._person_card(auth.uid(), x.id) order by x.followers desc, x.last_post desc), '[]'::jsonb)
  from (
    select p.id, a.last_post, (select count(*) from public.follows f where f.followee_id = p.id) as followers
    from (
      select o.author_id, max(o.created_at) as last_post
      from public.posts o
      where o.audience = 'community' and o.removed_at is null
      group by o.author_id
    ) a
    join public.profiles p on p.id = a.author_id
    left join public.user_settings s on s.user_id = p.id
    where auth.uid() is not null
      and p.id <> auth.uid()
      and p.username is not null
      and p.profile_visibility = 'public'
      and coalesce(s.suggest_me, true)
      and not public._blocked(auth.uid(), p.id)
      and not public._friends(auth.uid(), p.id)
      and not exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followee_id = p.id)
      and not exists (select 1 from public.posts o where o.author_id = p.id and o.removed_at > now() - interval '90 days')
    order by followers desc, a.last_post desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) x
$$;

-- 'followers' or 'following': yours only, newest first.
create function public.my_follow_list(p_list text, p_limit integer default 50, p_offset integer default 0)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public._person_card(auth.uid(), x.other) order by x.created_at desc, x.other), '[]'::jsonb)
  from (
    select case when p_list = 'followers' then f.follower_id else f.followee_id end as other, f.created_at
    from public.follows f
    where auth.uid() is not null
      and ((p_list = 'followers' and f.followee_id = auth.uid()) or (p_list = 'following' and f.follower_id = auth.uid()))
      and not public._blocked(f.follower_id, f.followee_id)
    order by f.created_at desc, 1
    limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
  ) x
$$;

revoke execute on function
  public._person_card(uuid, uuid), public.find_people(text), public.suggested_people(integer),
  public.my_follow_list(text, integer, integer)
  from public, anon, authenticated;
grant execute on function
  public.find_people(text), public.suggested_people(integer), public.my_follow_list(text, integer, integer)
  to authenticated;
