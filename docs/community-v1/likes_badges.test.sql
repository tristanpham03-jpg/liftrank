-- Access test for likes_badges.sql. ALWAYS rolled back; run only through scripts/staging-sql-test.mjs.
create function pg_temp.act_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.likes(p uuid, p_post uuid, p_on boolean) returns text language plpgsql as $$
begin
  perform pg_temp.act_as(p); perform public.set_post_like(p_post, p_on); return 'ok';
exception when others then return sqlerrm;
end $$;
-- What this person sees on a post: count, and whether they like it.
create function pg_temp.sees(p uuid, p_post uuid) returns text language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.act_as(p); j := public.get_post(p_post); return (j->>'like_count') || ' ' || (j->>'liked');
end $$;
create function pg_temp.bell(p uuid) returns text language plpgsql as $$
begin
  perform pg_temp.act_as(p);
  return (select coalesce(string_agg((x->'actor'->>'username') || ' ' || (x->>'like_count') || case when x->>'read_at' is null then ' new' else '' end, ','), '')
          from jsonb_array_elements(public.get_notifications(50)) x where x->>'type' = 'post_like');
end $$;
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000c3f01';
  b uuid := '00000000-0000-4000-8000-0000000c3f02';
  c uuid := '00000000-0000-4000-8000-0000000c3f03';
  m uuid := '00000000-0000-4000-8000-0000000c3f04';
  pub uuid; fr uuid; t text;
begin
  insert into auth.users (id, email) select id, 'cl' || right(id::text, 2) || '@example.com' from unnest(array[a, b, c, m]) id;
  update public.profiles set username = 'clm_' || right(id::text, 2), profile_visibility = 'public' where id in (a, b, c, m);
  update public.profiles set is_moderator = true where id = m;
  insert into public.posts (author_id, body, audience, client_id) values (a, 'hello', 'community', gen_random_uuid()) returning id into pub;
  insert into public.posts (author_id, body, audience, client_id) values (a, 'friends', 'friends', gen_random_uuid()) returning id into fr;
  execute 'set local role authenticated';

  -- L1 No direct access
  perform pg_temp.act_as(b);
  begin perform 1 from public.post_likes; raise exception 'L1: readable'; exception when insufficient_privilege then null; end;
  begin insert into public.post_likes (post_id, user_id) values (pub, a); raise exception 'L1: writable'; exception when insufficient_privilege then null; end;

  -- L2 Twice is once; only what you can see; your own tells nobody
  if pg_temp.likes(b, pub, true) <> 'ok' or pg_temp.likes(b, pub, true) <> 'ok' then raise exception 'L2: like'; end if;
  if pg_temp.sees(b, pub) <> '1 true' or pg_temp.sees(c, pub) <> '1 false' then raise exception 'L2: count'; end if;
  if pg_temp.likes(b, fr, true) <> 'not_found' or pg_temp.likes(b, gen_random_uuid(), true) <> 'not_found' then raise exception 'L2: hidden post'; end if;
  t := pg_temp.bell(a); if t <> 'clm_02 1 new' then raise exception 'L2: bell %', t; end if;
  if pg_temp.likes(a, fr, true) <> 'ok' then raise exception 'L2: own'; end if;
  t := pg_temp.bell(a); if t <> 'clm_02 1 new' then raise exception 'L2: own bell %', t; end if;

  -- L3 One row per post, latest person; on and off doesn't make it new again within the hour, but later it does
  perform pg_temp.act_as(a); perform public.mark_notifications_read(null);
  if pg_temp.likes(c, pub, true) <> 'ok' then raise exception 'L3'; end if;
  t := pg_temp.bell(a); if t <> 'clm_03 2' then raise exception 'L3: second %', t; end if;
  -- Liking your own post counts on the post, not as one of the "others" in your bell
  perform pg_temp.likes(a, pub, true);
  t := pg_temp.bell(a); if t <> 'clm_03 2' or pg_temp.sees(a, pub) <> '3 true' then raise exception 'L3: own like %', t; end if;
  perform pg_temp.likes(a, pub, false);
  perform pg_temp.likes(c, pub, false);
  t := pg_temp.bell(a); if t <> 'clm_02 1' then raise exception 'L3: unlike %', t; end if;
  perform pg_temp.likes(b, pub, false);
  t := pg_temp.bell(a); if t <> '' then raise exception 'L3: nobody %', t; end if;
  perform pg_temp.likes(b, pub, true);
  t := pg_temp.bell(a); if t <> 'clm_02 1' then raise exception 'L3: again %', t; end if;
  execute 'reset role';
  update public.notifications set created_at = now() - interval '2 hours' where post_id = pub;
  execute 'set local role authenticated';
  perform pg_temp.likes(c, pub, true);
  t := pg_temp.bell(a); if t <> 'clm_03 2 new' then raise exception 'L3: later %', t; end if;
  perform pg_temp.act_as(a);
  if public.unread_notification_count() <> 1 then raise exception 'L3: unread count'; end if;

  -- L4 Never sent to phones
  execute 'reset role';
  if public.claim_activity_push(c) <> '[]'::jsonb then raise exception 'L4: pushed'; end if;
  execute 'set local role authenticated';

  -- L5 Blocked: not counted for each other, can't like; taking a like back still works
  perform pg_temp.act_as(a); perform public.block_user(c);
  if pg_temp.sees(a, pub) <> '1 false' or pg_temp.bell(a) <> '' then raise exception 'L5: % / %', pg_temp.sees(a, pub), pg_temp.bell(a); end if;
  if pg_temp.likes(c, pub, false) <> 'ok' or pg_temp.likes(c, pub, true) <> 'not_found' then raise exception 'L5: like'; end if;
  t := pg_temp.bell(a); if t <> 'clm_02 1 new' then raise exception 'L5: names someone else %', t; end if;

  -- L6 Setting off; a removed post
  perform pg_temp.act_as(a); update public.user_settings set notify_likes = false where user_id = a;
  execute 'reset role'; delete from public.notifications where post_id = pub; delete from public.post_likes; execute 'set local role authenticated';
  if pg_temp.likes(b, pub, true) <> 'ok' or pg_temp.bell(a) <> '' then raise exception 'L6: setting'; end if;
  execute 'reset role'; update public.posts set removed_at = now(), body = null where id = pub; execute 'set local role authenticated';
  if pg_temp.likes(m, pub, true) <> 'not_found' or pg_temp.likes(a, pub, true) <> 'not_found' then raise exception 'L6: removed'; end if;

  -- V1 Only a moderator gives the badge; nobody writes or reads the column
  perform pg_temp.act_as(b);
  begin perform public.mod_set_verified(b, true); raise exception 'V1: self'; exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;
  begin update public.profiles set verified_at = now() where id = b; raise exception 'V1: writable'; exception when insufficient_privilege then null; end;
  begin perform verified_at from public.profiles; raise exception 'V1: readable'; exception when insufficient_privilege then null; end;
  perform pg_temp.act_as(m); perform public.mod_set_verified(b, true); perform public.mod_set_verified(a, true); perform public.mod_set_verified(a, false);
  perform pg_temp.act_as(c);
  if not (b = any (public.verified_people())) or a = any (public.verified_people()) then raise exception 'V1: list'; end if;

  -- V2 Saving other settings keeps it; a new name takes it away
  perform pg_temp.act_as(b);
  perform public.update_my_profile(p_display_name => '', p_bio => 'coach', p_preferred_unit => 'kg', p_profile_visibility => 'public');
  if not (b = any (public.verified_people())) then raise exception 'V2: lost on save'; end if;
  perform public.update_my_profile(p_display_name => 'Someone Famous', p_bio => 'coach', p_preferred_unit => 'kg', p_profile_visibility => 'public');
  if b = any (public.verified_people()) then raise exception 'V2: kept after rename'; end if;
  perform pg_temp.act_as(m); perform public.mod_set_verified(b, true);
  execute 'reset role'; update public.profiles set username = 'clm_new' where id = b;
  if (select verified_at from public.profiles where id = b) is not null then raise exception 'V2: username'; end if;

  if has_function_privilege('anon', 'public.set_post_like(uuid, boolean)', 'execute') or has_function_privilege('anon', 'public.verified_people()', 'execute')
    or has_function_privilege('anon', 'public.mod_set_verified(uuid, boolean)', 'execute') or has_function_privilege('authenticated', 'public._post_likes(uuid, uuid)', 'execute')
    or has_function_privilege('authenticated', 'public._post_json(uuid, uuid)', 'execute') or has_function_privilege('authenticated', 'public._visible_notifications(uuid)', 'execute') then raise exception 'grants'; end if;
  raise notice 'likes_badges: all passed';
end $$;
