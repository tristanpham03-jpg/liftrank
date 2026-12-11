-- LiftRank 0027 — one gym, however it's spelled.
--
-- "Berkeley RSF", "berkeley-rsf" and "Berkelee RSF" should all be the same gym. No extensions: a small SQL
-- similarity (character pairs, Dice coefficient) on a normalized name key.
--   • search_gyms also finds near spellings ("berkelee" finds Berkeley RSF).
--   • similar_gyms: the "did you mean…?" list shown before adding a gym.
--   • submit_gym reuses a gym whose normalized name and city match (punctuation, spacing, case, "gym"), and
--     follows a gym that was merged into another.
--   • mod_merge_gym: a moderator moves everyone, their lifts and the equipment list from a duplicate to the
--     right gym. The duplicate is kept as rejected (its record history stays) and points at the gym it joined.
--
-- Additive: one nullable column, helper functions, and replaced bodies of submit_gym and search_gyms (same
-- signatures, so their grants stay).

alter table public.gyms add column merged_into uuid references public.gyms (id) on delete set null;

-- ───────────── Helpers ─────────────
-- Lowercase letters and digits only, minus filler words, so "The Berkeley RSF Gym" → "berkeleyrsf".
create function public._gym_key(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(nullif(k, ''), regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]', '', 'g'))
  from (
    select regexp_replace(
      regexp_replace(lower(coalesce(p, '')), '\m(the|gym|gyms|fitness|center|centre|club)\M', '', 'g'),
      '[^a-z0-9]', '', 'g') as k
  ) x
$$;

-- 0..1: how alike two names are (Dice coefficient over character pairs of their keys).
create function public._gym_similarity(a text, b text)
returns real
language sql
immutable
set search_path = ''
as $$
  with k as (select public._gym_key(a) as ka, public._gym_key(b) as kb),
  pa as (select substr(ka, i, 2) as g from k, generate_series(1, greatest(char_length(ka) - 1, 0)) i),
  pb as (select substr(kb, i, 2) as g from k, generate_series(1, greatest(char_length(kb) - 1, 0)) i),
  shared as (select count(*) as n from (select g from pa intersect all select g from pb) s)
  select case
    when (select ka from k) = '' or (select kb from k) = '' then 0
    when (select ka from k) = (select kb from k) then 1
    when (select count(*) from pa) + (select count(*) from pb) = 0 then 0
    else (2.0 * (select n from shared) / ((select count(*) from pa) + (select count(*) from pb)))::real
  end
$$;

-- ───────────── Search: near spellings too ─────────────
create or replace function public.search_gyms(p_query text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public._gym_json(g.id) order by g.rank, g.sim desc, g.name), '[]'::jsonb)
  from (
    select gy.id, gy.name, s.sim,
      case
        when lower(gy.name) like lower(btrim(p_query)) || '%' then 0
        when gy.name ilike '%' || q.q || '%' or gy.city ilike '%' || q.q || '%' then 1
        else 2
      end as rank
    from public.gyms gy
    cross join (select replace(replace(btrim(coalesce(p_query, '')), '%', ''), '_', '') as q) q
    cross join lateral (select public._gym_similarity(gy.name, p_query) as sim) s
    where auth.uid() is not null
      and char_length(btrim(coalesce(p_query, ''))) >= 2
      and (gy.status = 'approved' or (gy.status = 'pending' and gy.submitted_by = auth.uid()))
      and (gy.name ilike '%' || q.q || '%' or gy.city ilike '%' || q.q || '%' or s.sim >= 0.5)
    order by rank, s.sim desc, gy.name
    limit 20
  ) g
$$;

-- ───────────── "Did you mean…?" before adding a gym ─────────────
-- Gyms you could pick instead: alike in name, and in the same (or a similarly spelled) city when one is given.
create function public.similar_gyms(p_name text, p_city text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public._gym_json(x.id) order by x.sim desc, x.name), '[]'::jsonb)
  from (
    select gy.id, gy.name, public._gym_similarity(gy.name, p_name) as sim
    from public.gyms gy
    where auth.uid() is not null
      and char_length(btrim(coalesce(p_name, ''))) >= 2
      and (gy.status = 'approved' or (gy.status = 'pending' and gy.submitted_by = auth.uid()))
      and public._gym_similarity(gy.name, p_name) >= 0.7
      and (btrim(coalesce(p_city, '')) = '' or lower(gy.city) = lower(btrim(p_city))
           or public._gym_similarity(gy.city, p_city) >= 0.6)
    order by sim desc, gy.name
    limit 5
  ) x
$$;

-- ───────────── Adding a gym: reuse the same one however it's typed ─────────────
create or replace function public.submit_gym(
  p_name text, p_address text, p_city text, p_region text, p_country text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_city text := btrim(coalesce(p_city, ''));
  v_country text := btrim(coalesce(p_country, ''));
  v_address text := nullif(btrim(coalesce(p_address, '')), '');
  v_region text := nullif(btrim(coalesce(p_region, '')), '');
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 100 then raise exception 'invalid_gym_name'; end if;
  if char_length(v_city) < 1 or char_length(v_city) > 100 then raise exception 'invalid_city'; end if;
  if char_length(v_country) < 2 or char_length(v_country) > 100 then raise exception 'invalid_country'; end if;
  if char_length(coalesce(v_address, '')) > 200 or char_length(coalesce(v_region, '')) > 100 then
    raise exception 'invalid_address';
  end if;

  -- Same gym already known (approved, or your own submission), however it's punctuated or spaced?
  -- A gym that was merged into another leads to that one.
  select coalesce(m.id, g.id) into v_id
  from public.gyms g
  left join public.gyms m on m.id = g.merged_into and m.status = 'approved'
  where public._gym_key(g.name) = public._gym_key(v_name)
    and lower(g.city) = lower(v_city) and lower(g.country) = lower(v_country)
    and (g.status = 'approved' or (g.status = 'pending' and g.submitted_by = v_uid) or m.id is not null)
  order by m.id is not null desc, g.status = 'approved' desc
  limit 1;
  if v_id is not null then return v_id; end if;

  if (select count(*) from public.gyms where submitted_by = v_uid and status = 'pending') >= 3 then
    raise exception 'too_many_pending';
  end if;

  insert into public.gyms (name, address, city, region, country, submitted_by)
  values (v_name, v_address, v_city, v_region, v_country, v_uid)
  returning id into v_id;
  return v_id;
end;
$$;

-- ───────────── Moderation ─────────────
-- Gyms that may be the same as this one (any status but rejected), with how many people use each.
create function public.mod_similar_gyms(p_gym_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_gym public.gyms%rowtype;
begin
  if not public._is_moderator(auth.uid()) then raise exception 'forbidden'; end if;
  select * into v_gym from public.gyms where id = p_gym_id;
  if not found then raise exception 'not_found'; end if;
  return (
    select coalesce(jsonb_agg(public._gym_json(x.id) || jsonb_build_object('members', x.members) order by x.sim desc), '[]'::jsonb)
    from (
      select gy.id, public._gym_similarity(gy.name, v_gym.name) as sim,
        (select count(*) from public.profiles p where p.primary_gym_id = gy.id) as members
      from public.gyms gy
      where gy.id <> v_gym.id and gy.status <> 'rejected'
        and public._gym_similarity(gy.name, v_gym.name) >= 0.6
        and (lower(gy.city) = lower(v_gym.city) or public._gym_similarity(gy.city, v_gym.city) >= 0.6)
      order by sim desc
      limit 5
    ) x
  );
end;
$$;

-- Merge a duplicate into the right gym: its people, their lifts and its equipment move over. The duplicate
-- stays as rejected, pointing at the gym it joined, so its record history is kept and re-adding it lands here.
create function public.mod_merge_gym(p_from uuid, p_into uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public._is_moderator(auth.uid()) then raise exception 'forbidden'; end if;
  if p_from is null or p_into is null or p_from = p_into then raise exception 'invalid_request'; end if;
  if not exists (select 1 from public.gyms where id = p_from and status <> 'rejected') then raise exception 'not_found'; end if;
  if not exists (select 1 from public.gyms where id = p_into and status = 'approved') then raise exception 'merge_target_not_approved'; end if;

  -- Memberships move in place, so nobody ever has two primary rows (one primary per person is a unique index).
  -- Someone already in both: keep their row for the right gym (primary if either was) and drop the duplicate's.
  update public.gym_memberships i set is_primary = i.is_primary or f.is_primary
  from public.gym_memberships f
  where f.gym_id = p_from and i.gym_id = p_into and i.user_id = f.user_id;
  delete from public.gym_memberships f
  where f.gym_id = p_from and exists (select 1 from public.gym_memberships i where i.gym_id = p_into and i.user_id = f.user_id);
  update public.gym_memberships set gym_id = p_into where gym_id = p_from;

  -- Moves each person between gym boards (the profile trigger re-checks both gyms' records).
  update public.profiles set primary_gym_id = p_into, updated_at = now() where primary_gym_id = p_from;
  update public.lifts set gym_id = p_into where gym_id = p_from;
  update public.gym_equipment set gym_id = p_into where gym_id = p_from;

  update public.gyms set status = 'rejected', merged_into = p_into where id = p_from;
  -- Anything that had been merged into the duplicate follows it.
  update public.gyms set merged_into = p_into where merged_into = p_from;
end;
$$;

-- ───────────── Access ─────────────
revoke execute on function public._gym_key(text), public._gym_similarity(text, text),
  public.similar_gyms(text, text), public.mod_similar_gyms(uuid), public.mod_merge_gym(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.similar_gyms(text, text), public.mod_similar_gyms(uuid), public.mod_merge_gym(uuid, uuid)
  to authenticated;
