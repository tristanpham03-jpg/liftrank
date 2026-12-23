-- Access test for people.sql. ALWAYS rolled back; run only through scripts/staging-sql-test.mjs.
do $$
declare
  v uuid := '00000000-0000-4000-8000-0000000c0d01';  -- the one looking
  a uuid := '00000000-0000-4000-8000-0000000c0d02';  -- public, posts to Community
  b uuid := '00000000-0000-4000-8000-0000000c0d03';  -- public, posts to Followers only
  c uuid := '00000000-0000-4000-8000-0000000c0d04';  -- friends-only profile, posts to Community
  d uuid := '00000000-0000-4000-8000-0000000c0d05';  -- public, posts, switched suggestions off
  e uuid := '00000000-0000-4000-8000-0000000c0d06';  -- public, posts, had a post removed
  j jsonb; n int;
begin
  insert into auth.users (id, email) select id, 'cd' || right(id::text, 2) || '@example.com' from unnest(array[v, a, b, c, d, e]) id;
  update public.profiles set username = 'cdp_' || right(id::text, 2), display_name = 'Zyx Vlorp' || right(id::text, 2), bio = 'bio', profile_visibility = 'public',
    created_at = now() - interval '3 days' where id in (v, a, b, c, d, e);
  update public.profiles set profile_visibility = 'friends' where id = c;
  insert into public.user_settings (user_id) select id from unnest(array[v, a, b, c, d, e]) id on conflict do nothing;
  insert into public.posts (author_id, client_id, body, audience) values
    (a, gen_random_uuid(), 'x', 'community'), (b, gen_random_uuid(), 'x', 'followers'), (c, gen_random_uuid(), 'x', 'community'),
    (d, gen_random_uuid(), 'x', 'community'), (e, gen_random_uuid(), 'x', 'community');
  insert into public.posts (author_id, client_id, body, audience, removed_at) values (e, gen_random_uuid(), null, 'community', now());

  -- F1 Suggestions: only a, once d has switched itself off (as itself, through the granted column)
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  update public.user_settings set suggest_me = false where user_id = d;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  update public.user_settings set suggest_me = false where user_id = a;  -- someone else's row: no effect
  j := public.suggested_people(50);
  if not j @> jsonb_build_array(jsonb_build_object('id', a, 'can_follow', true, 'following', false)) then raise exception 'F1: a missing %', j; end if;
  if exists (select 1 from jsonb_array_elements(j) x where x->>'id' in (v::text, b::text, c::text, d::text, e::text)) then raise exception 'F1: someone who should not be suggested %', j; end if;

  -- F2 Search: username, any word of a name, "@"; a non-public profile is findable but shows no bio or count
  if public.find_people('cdp_02')->0->>'id' <> a::text or public.find_people('@CDP_02')->0->>'id' <> a::text then raise exception 'F2: username'; end if;
  if jsonb_array_length(public.find_people('vlorp')) <> 5 then raise exception 'F2: second word %', public.find_people('vlorp'); end if;
  if public.find_people('lorp') <> '[]' or public.find_people('c') <> '[]' or public.find_people('%%') <> '[]' then raise exception 'F2: too loose'; end if;
  j := public.find_people('cdp_04')->0;
  if j->>'bio' is not null or j->>'followers' is not null or (j->>'can_follow')::boolean then raise exception 'F2: private card %', j; end if;

  -- F3 Follow → out of suggestions, into both lists; each person reads only their own
  perform public.follow_user(a);
  if public.suggested_people(50) @> jsonb_build_array(jsonb_build_object('id', a)) then raise exception 'F3: still suggested'; end if;
  if public.my_follow_list('following')->0->>'id' <> a::text or public.my_follow_list('followers') <> '[]' then raise exception 'F3: following'; end if;
  if public.my_follow_list('anything') <> '[]' then raise exception 'F3: odd list'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  j := public.my_follow_list('followers');
  if j->0->>'id' <> v::text or (j->0->>'following')::boolean or jsonb_array_length(j) <> 1 then raise exception 'F3: followers %', j; end if;
  perform public.remove_follower(v);
  if public.my_follow_list('followers') <> '[]' then raise exception 'F3: removed follower'; end if;

  -- F4 Blocked either way: gone from search and suggestions, for both
  perform public.block_user(v);
  if public.find_people('cdp_01') <> '[]' then raise exception 'F4: blocker finds blocked'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  if public.find_people('cdp_02') <> '[]' or public.suggested_people(50) @> jsonb_build_array(jsonb_build_object('id', a)) then raise exception 'F4: blocked finds blocker'; end if;

  -- F5 Friends aren't suggested; signed out sees nothing; grants
  execute 'reset role';
  delete from public.blocks where blocker_id = a;
  insert into public.friendships (requester_id, addressee_id, status, responded_at) values (a, v, 'accepted', now());
  if public.suggested_people(50) @> jsonb_build_array(jsonb_build_object('id', a)) then raise exception 'F5: friend suggested'; end if;
  perform set_config('request.jwt.claims', '{}', true);
  if public.find_people('cdp_02') <> '[]' or public.suggested_people(50) <> '[]' or public.my_follow_list('followers') <> '[]' then raise exception 'F5: signed out'; end if;
  if has_function_privilege('anon', 'public.find_people(text)', 'execute') or has_function_privilege('anon', 'public.suggested_people(integer)', 'execute')
     or has_function_privilege('anon', 'public.my_follow_list(text, integer, integer)', 'execute')
     or has_function_privilege('authenticated', 'public._person_card(uuid, uuid)', 'execute') then raise exception 'F5: grants'; end if;
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
    and p.proname in ('_person_card', 'find_people', 'suggested_people', 'my_follow_list') and not coalesce(p.proconfig @> array['search_path=""'], false);
  if n <> 0 then raise exception 'F5: search_path'; end if;
  raise notice 'people: all passed';
end;
$$;
