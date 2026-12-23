-- Access test for near_me.sql. ALWAYS rolled back; run only through scripts/staging-sql-test.mjs.
create function pg_temp.near(p_viewer uuid, p_gym uuid) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_viewer, 'role', 'authenticated')::text, true);
  return (select string_agg(right(x->>'username', 2) || ':' || (x->>'match') || coalesce(x->>'within', '') || ':' || (x->>'place'), ' | ' order by x->>'username')
          from jsonb_array_elements(public.people_near(p_gym, 100)) x);
end $$;
do $$
declare
  v uuid := '00000000-0000-4000-8000-0000000c0e01';  -- looking, not listed
  a uuid := '00000000-0000-4000-8000-0000000c0e02';  -- gym 1, shows it
  b uuid := '00000000-0000-4000-8000-0000000c0e03';  -- gym 1, city only
  c uuid := '00000000-0000-4000-8000-0000000c0e04';  -- gym 2 (next city, ~8 miles), shows it
  d uuid := '00000000-0000-4000-8000-0000000c0e05';  -- gym 2, city only
  e uuid := '00000000-0000-4000-8000-0000000c0e06';  -- gym 1, never opted in
  g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid(); g3 uuid := gen_random_uuid(); g4 uuid := gen_random_uuid();
  r text; j jsonb; n int;
begin
  insert into auth.users (id, email) select id, 'ce' || right(id::text, 2) || '@example.com' from unnest(array[v, a, b, c, d, e]) id;
  update public.profiles set username = 'cep_' || right(id::text, 2), profile_visibility = 'public' where id in (v, a, b, c, d, e);
  insert into public.gyms (id, name, city, region, country, status, latitude, longitude) values
    (g1, 'Zed One', 'Zedville', 'CA', 'Testland', 'approved', 10.0, 10.0), (g2, 'Zed Two', 'Yarrow', 'CA', 'Testland', 'approved', 10.116, 10.0),
    (g3, 'Zed Far', 'Zedville', 'TX', 'Testland', 'approved', 20.0, 20.0), (g4, 'Zed Pending', 'Zedville', 'CA', 'Testland', 'pending', null, null);
  update public.profiles set primary_gym_id = g1 where id in (a, b, e);
  update public.profiles set primary_gym_id = g2 where id in (c, d);

  -- N1 Opting in: needs a public profile and an approved gym; nobody is listed by default
  execute 'set local role authenticated';
  if pg_temp.near(v, g1) is not null then raise exception 'N1: listed without asking'; end if;
  begin perform public.set_near_me(true); raise exception 'N1: no gym'; exception when others then if sqlerrm <> 'near_me_needs_gym' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.set_near_me(true);
  begin insert into public.near_me (user_id) values (e); raise exception 'N1: direct write'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.set_near_me(true, false);
  if exists (select 1 from public.near_me where user_id = a) then raise exception 'N1: read another person''s row'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform public.set_near_me(true);
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  perform public.set_near_me(true, false);

  -- N2 From gym 1: a at the gym, b only as "in the city", c by distance band, d not at all (would reveal the gym)
  r := pg_temp.near(v, g1);
  if r is distinct from '02:gym:Zed One, Zedville | 03:city:Zedville | 04:near10:Zed Two, Yarrow' then raise exception 'N2: %', r; end if;
  r := pg_temp.near(v, g2);
  if r is distinct from '02:near10:Zed One, Zedville | 04:gym:Zed Two, Yarrow | 05:city:Yarrow' then raise exception 'N2b: %', r; end if;
  -- Same city name in another region isn't the same city
  if pg_temp.near(v, g3) is not null then raise exception 'N2c: %', pg_temp.near(v, g3); end if;
  -- You don't see yourself; nothing about coordinates comes back
  if pg_temp.near(a, g1) like '%02:%' then raise exception 'N2d: self'; end if;
  j := public.people_near(g1);
  if j::text ~* 'latitude|longitude|miles' then raise exception 'N2e: location detail %', j; end if;
  begin perform public.people_near(g4); raise exception 'N2f: pending gym'; exception when others then if sqlerrm <> 'invalid_gym' then raise; end if; end;

  -- N3 Going private, being blocked, turning it off: gone at once
  execute 'reset role';
  update public.profiles set profile_visibility = 'friends' where id = c;
  insert into public.blocks (blocker_id, blocked_id) values (b, v);
  execute 'set local role authenticated';
  if pg_temp.near(v, g1) is distinct from '02:gym:Zed One, Zedville' then raise exception 'N3: %', pg_temp.near(v, g1); end if;
  if pg_temp.near(b, g1) is distinct from '02:gym:Zed One, Zedville' then raise exception 'N3b: %', pg_temp.near(b, g1); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.set_near_me(false);
  if pg_temp.near(v, g1) is not null then raise exception 'N3c: still listed'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin perform public.set_near_me(true); raise exception 'N3d: private opt-in'; exception when others then if sqlerrm <> 'near_me_needs_public' then raise; end if; end;

  -- N4 Limits, signed out, grants
  execute 'reset role';
  update public.near_me_searches set n = 120 where user_id = v;
  execute 'set local role authenticated';
  begin perform pg_temp.near(v, g1); raise exception 'N4: no limit'; exception when others then if sqlerrm <> 'rate_limited' then raise; end if; end;
  begin perform 1 from public.near_me_searches; raise exception 'N4: counter readable'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', '{}', true);
  begin perform public.people_near(g1); raise exception 'N4: signed out'; exception when others then if sqlerrm <> 'not_authenticated' then raise; end if; end;
  execute 'reset role';
  if has_function_privilege('anon', 'public.people_near(uuid, integer)', 'execute') or has_function_privilege('anon', 'public.set_near_me(boolean, boolean)', 'execute') then raise exception 'N4: grants'; end if;
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.proname in ('people_near', 'set_near_me') and not coalesce(p.proconfig @> array['search_path=""'], false);
  if n <> 0 then raise exception 'N4: search_path'; end if;
  raise notice 'near_me: all passed';
end;
$$;
