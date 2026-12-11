-- Functional test for migration 0027 (gym duplicates), always rolled back (ends in an exception):
--   (echo "begin;"; cat supabase/migrations/20261211000200_*.sql tests/sql/2700_*.test.sql; echo "rollback;")
do $$
declare
  m uuid := '00000000-0000-4000-8000-00000000f701';
  a uuid := '00000000-0000-4000-8000-00000000f702';
  rsf uuid; typo uuid;
begin
  -- 1. Grants: helpers are internal; the three callable functions are for signed-in users only.
  if has_function_privilege('authenticated', 'public._gym_similarity(text, text)', 'execute')
     or has_function_privilege('authenticated', 'public._gym_key(text)', 'execute')
     or has_function_privilege('anon', 'public.similar_gyms(text, text)', 'execute')
     or has_function_privilege('anon', 'public.mod_merge_gym(uuid, uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.similar_gyms(text, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.mod_similar_gyms(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.mod_merge_gym(uuid, uuid)', 'execute') then
    raise exception '1: grants'; end if;

  -- 2. The name key and similarity.
  if public._gym_key('The Berkeley RSF Gym') <> 'berkeleyrsf' then raise exception '2: key'; end if;
  if public._gym_similarity('Berkeley RSF', 'berkeley-rsf') <> 1 then raise exception '2: same key'; end if;
  if public._gym_similarity('Berkeley RSF', 'Berkelee RSF') < 0.7 then raise exception '2: typo too far'; end if;
  if public._gym_similarity('Equinox', 'Planet Fitness') > 0.3 then raise exception '2: unrelated too close'; end if;

  -- 3. Merge with a person whose primary gym is the duplicate (one primary per person stays true).
  insert into auth.users (id, email) values (m, 't2701@example.com'), (a, 't2702@example.com');
  update public.profiles set is_moderator = true where id = m;
  insert into public.gyms (name, city, country, status, latitude, longitude) values ('Berkeley RSF', 'Berkeley', 'USA', 'approved', 37.87, -122.26) returning id into rsf;
  insert into public.gyms (name, city, country, status, submitted_by) values ('Berkelee RSF', 'Berkeley', 'USA', 'pending', a) returning id into typo;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.set_primary_gym(typo);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  if not exists (select 1 from jsonb_array_elements(public.mod_similar_gyms(typo)) g where (g ->> 'id')::uuid = rsf) then
    raise exception '3: duplicate not suggested'; end if;
  perform public.mod_merge_gym(typo, rsf);
  if (select primary_gym_id from public.profiles where id = a) <> rsf then raise exception '3: profile not moved'; end if;
  if not exists (select 1 from public.gym_memberships where user_id = a and gym_id = rsf and is_primary) then raise exception '3: membership not moved'; end if;
  if exists (select 1 from public.gym_memberships where gym_id = typo) then raise exception '3: membership left behind'; end if;
  if (select merged_into from public.gyms where id = typo) <> rsf then raise exception '3: merged_into'; end if;

  -- 4. Re-adding the merged spelling lands on the right gym.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if public.submit_gym('Berkelee RSF', null, 'Berkeley', null, 'USA') <> rsf then raise exception '4: resubmit'; end if;

  raise exception 'TEST_2700_OK';
end $$;
