-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- SBLift Community — SBL near me: people who chose to be found at their gym or in their city.
--
-- Needs milestone1.sql and people.sql.
--   • Off until someone turns it on. Never a device location: only the approved gym already on their profile.
--   • Only while their profile is public and that gym is approved; otherwise they're simply not listed.
--   • They choose what shows: their gym, or only its city. City-only people never appear in gym or distance matches,
--     which would give the gym away.
--   • Coordinates and exact distances never leave the database. Distance is measured from the gym being LOOKED AT to
--     the gym already shown on the card, so searching from different gyms reveals nothing more.
--   • Looking doesn't require being listed (as decided in the community plan), but it's limited per hour.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════

create table public.near_me (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  show_gym boolean not null default true,
  created_at timestamptz not null default now()
);
-- How many searches this hour (one row per person, reset as hours pass).
create table public.near_me_searches (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  hour timestamptz not null,
  n integer not null
);
alter table public.near_me enable row level security;
alter table public.near_me_searches enable row level security;
revoke all on public.near_me, public.near_me_searches from anon, authenticated;
grant select on public.near_me to authenticated;
create policy near_me_own on public.near_me for select to authenticated using (user_id = auth.uid());

create function public.set_near_me(p_listed boolean, p_show_gym boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not coalesce(p_listed, false) then
    delete from public.near_me where user_id = v_uid;
    return;
  end if;
  if not exists (select 1 from public.profiles where id = v_uid and username is not null and profile_visibility = 'public') then
    raise exception 'near_me_needs_public';
  end if;
  if not exists (select 1 from public.profiles p join public.gyms g on g.id = p.primary_gym_id where p.id = v_uid and g.status = 'approved') then
    raise exception 'near_me_needs_gym';
  end if;
  insert into public.near_me (user_id, show_gym) values (v_uid, coalesce(p_show_gym, true))
  on conflict (user_id) do update set show_gym = excluded.show_gym;
end;
$$;

-- People listed at one approved gym, in its city, or (when they show their gym) within 25 miles of it.
create function public.people_near(p_gym uuid, p_limit integer default 60)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_g public.gyms%rowtype;
  v_n integer;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_g from public.gyms where id = p_gym and status = 'approved';
  if not found then raise exception 'invalid_gym'; end if;
  insert into public.near_me_searches as s (user_id, hour, n) values (v_uid, date_trunc('hour', now()), 1)
  on conflict (user_id) do update
    set n = case when s.hour = excluded.hour then s.n + 1 else 1 end, hour = excluded.hour
  returning n into v_n;
  if v_n > 120 then raise exception 'rate_limited'; end if;

  return (
    select coalesce(jsonb_agg(public._person_card(v_uid, y.user_id) || jsonb_build_object(
      'match', case y.rank when 0 then 'gym' when 1 then 'city' else 'near' end,
      -- Only for a distance match, and only as a band.
      'within', case when y.rank = 2 then case when y.miles <= 5 then 5 when y.miles <= 10 then 10 else 25 end end,
      'place', case when y.show_gym then y.gym_name || ', ' || y.city else y.city end)
      order by y.rank, y.created_at desc, y.user_id), '[]'::jsonb)
    from (
      select x.*, case when x.show_gym and x.gym_id = v_g.id then 0 when x.same_city then 1 else 2 end as rank
      from (
        select n.user_id, n.show_gym, n.created_at, g.id as gym_id, g.name as gym_name, g.city,
          lower(btrim(g.city)) = lower(btrim(v_g.city)) and lower(btrim(coalesce(g.region, ''))) = lower(btrim(coalesce(v_g.region, '')))
            and lower(btrim(g.country)) = lower(btrim(v_g.country)) as same_city,
          case when n.show_gym then public._miles(v_g.latitude, v_g.longitude, g.latitude, g.longitude) end as miles
        from public.near_me n
        join public.profiles p on p.id = n.user_id
        join public.gyms g on g.id = p.primary_gym_id
        where n.user_id <> v_uid and p.username is not null and p.profile_visibility = 'public' and g.status = 'approved'
          and not public._blocked(v_uid, n.user_id)
      ) x
      where x.same_city or (x.show_gym and (x.gym_id = v_g.id or x.miles <= 25))
      order by rank, x.created_at desc, x.user_id
      limit least(greatest(coalesce(p_limit, 60), 1), 100)
    ) y
  );
end;
$$;

revoke execute on function public.set_near_me(boolean, boolean), public.people_near(uuid, integer) from public, anon, authenticated;
grant execute on function public.set_near_me(boolean, boolean), public.people_near(uuid, integer) to authenticated;
