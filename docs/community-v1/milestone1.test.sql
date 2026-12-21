-- Access-control and behaviour test for docs/community-v1/milestone1.sql. ALWAYS rolled back.
-- Run only through scripts/staging-sql-test.mjs, which checks the target is the allow-listed STAGING project
-- (never production) and wraps:  begin; milestone1.sql; this file; rollback;
-- Raises at the first failure ("Tn: …"); finishes with a notice "milestone1: all passed".
-- Calls are made as role `authenticated` with JWT claims, exactly as PostgREST does, so grants and RLS are tested.
do $$
declare
  a  uuid := '00000000-0000-4000-8000-0000000c0a01';  -- author, public profile
  f  uuid := '00000000-0000-4000-8000-0000000c0a02';  -- open follower of a (not a friend)
  fr uuid := '00000000-0000-4000-8000-0000000c0a03';  -- approved friend of a
  s  uuid := '00000000-0000-4000-8000-0000000c0a04';  -- any other signed-in user
  bl uuid := '00000000-0000-4000-8000-0000000c0a05';  -- will be blocked by a
  m  uuid := '00000000-0000-4000-8000-0000000c0a06';  -- moderator
  pv uuid := '00000000-0000-4000-8000-0000000c0a07';  -- private profile
  nw uuid := '00000000-0000-4000-8000-0000000c0a08';  -- brand-new account
  pc uuid; pf uuid; pfr uuid; pph uuid; pid uuid; c1 uuid; c2 uuid; r1 uuid; n int; j jsonb; ok boolean;
begin
  -- ── Setup (as the table owner) ──
  insert into auth.users (id, email) values
    (a, 'cm1a@example.com'), (f, 'cm1f@example.com'), (fr, 'cm1fr@example.com'), (s, 'cm1s@example.com'),
    (bl, 'cm1bl@example.com'), (m, 'cm1m@example.com'), (pv, 'cm1pv@example.com'), (nw, 'cm1nw@example.com');
  update public.profiles set username = 'cm1_' || right(id::text, 4), created_at = now() - interval '3 days'
  where id in (a, f, fr, s, bl, m, pv, nw);
  update public.profiles set created_at = now() where id = nw;
  update public.profiles set profile_visibility = 'private' where id = pv;
  update public.profiles set is_moderator = true where id = m;
  insert into public.friendships (requester_id, addressee_id, status, responded_at) values (a, fr, 'accepted', now());

  -- ── T1 Direct writes are refused; everything goes through functions ──
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  begin insert into public.posts (author_id, client_id, body, audience) values (s, gen_random_uuid(), 'x', 'community');
    raise exception 'T1: direct post insert allowed';
  exception when insufficient_privilege then null; end;
  begin insert into public.follows (follower_id, followee_id) values (s, a); raise exception 'T1: direct follow insert allowed';
  exception when insufficient_privilege then null; end;
  begin insert into public.comments (post_id, author_id, body) values (gen_random_uuid(), s, 'x'); raise exception 'T1: direct comment insert allowed';
  exception when insufficient_privilege then null; end;
  begin perform public._can_view_post(s, a, 'friends', null); raise exception 'T1: internal rule callable';
  exception when insufficient_privilege then null; end;
  begin perform public._post_json(s, gen_random_uuid()); raise exception 'T1: _post_json callable';
  exception when insufficient_privilege then null; end;

  -- ── T2 Posting: validation, physique confirmation, idempotency, new-account limit ──
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform public.create_post(gen_random_uuid(), '   ', null, 'community'); raise exception 'T2: empty post';
  exception when others then if sqlerrm <> 'post_empty' then raise; end if; end;
  begin perform public.create_post(gen_random_uuid(), repeat('x', 2001), null, 'community'); raise exception 'T2: long post';
  exception when others then if sqlerrm <> 'post_too_long' then raise; end if; end;
  begin perform public.create_post(gen_random_uuid(), 'hi', 'rating', 'community'); raise exception 'T2: bad category';
  exception when others then if sqlerrm <> 'invalid_request' then raise; end if; end;
  begin perform public.create_post(gen_random_uuid(), 'check', 'physique', 'followers'); raise exception 'T2: physique beyond friends unconfirmed';
  exception when others then if sqlerrm <> 'confirm_audience' then raise; end if; end;
  pph := public.create_post(gen_random_uuid(), 'physique to friends needs no confirmation', 'physique', 'friends');
  pid := gen_random_uuid();
  pc := public.create_post(pid, 'community post', 'form_check', 'community');
  if public.create_post(pid, 'retried publish', null, 'friends') <> pc then raise exception 'T2: retry made a second post'; end if;
  if (select count(*) from public.posts where author_id = a) <> 2 then raise exception 'T2: post count'; end if;
  pf := public.create_post(gen_random_uuid(), 'followers post', null, 'followers');
  pfr := public.create_post(gen_random_uuid(), 'friends post', 'question', 'friends', true, false);

  perform set_config('request.jwt.claims', json_build_object('sub', nw, 'role', 'authenticated')::text, true);
  for i in 1..3 loop perform public.create_post(gen_random_uuid(), 'new ' || i, null, 'community'); end loop;
  begin perform public.create_post(gen_random_uuid(), 'new 4', null, 'community'); raise exception 'T2: new-account limit';
  exception when others then if sqlerrm <> 'rate_limited' then raise; end if; end;

  -- ── T3 Follows ──
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  perform public.follow_user(a);
  perform public.follow_user(a);  -- repeat is harmless
  begin perform public.follow_user(f); raise exception 'T3: self-follow';
  exception when others then if sqlerrm <> 'invalid_request' then raise; end if; end;
  begin perform public.follow_user(pv); raise exception 'T3: followed a private profile';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  if (select count(*) from public.follows) <> 1 then raise exception 'T3: follower sees % follows (own only)', (select count(*) from public.follows); end if;
  execute 'reset role';
  if (select count(*) from public.notifications where recipient_id = a and type = 'new_follower') <> 1 then
    raise exception 'T3: follow notification count'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  if (select count(*) from public.follows) <> 0 then raise exception 'T3: stranger can read others'' follows'; end if;

  -- ── T4 The visibility matrix: get_post, direct table reads, feeds ──
  -- viewer → community / followers / friends
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  if public.get_post(pc) is null or public.get_post(pf) is not null or public.get_post(pfr) is not null then raise exception 'T4: stranger'; end if;
  if (select count(*) from public.posts where author_id = a) <> 1 then raise exception 'T4: stranger direct read'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  if public.get_post(pc) is null or public.get_post(pf) is null or public.get_post(pfr) is not null then raise exception 'T4: follower'; end if;
  if (select count(*) from public.posts where author_id = a) <> 2 then raise exception 'T4: follower direct read'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', fr, 'role', 'authenticated')::text, true);
  if public.get_post(pc) is null or public.get_post(pf) is null or public.get_post(pfr) is null or public.get_post(pph) is null then
    raise exception 'T4: friend'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if (select count(*) from public.posts where author_id = a) <> 4 then raise exception 'T4: author direct read'; end if;
  perform set_config('request.jwt.claims', '{}', true);
  begin
    if public.get_post(pc) is not null then raise exception 'T4: no-user read a post'; end if;
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  execute 'set local role anon';
  begin perform count(*) from public.posts; raise exception 'T4: anon can read posts';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  j := public.community_feed(null, null, 50);
  if not exists (select 1 from jsonb_array_elements(j) e where (e->>'id')::uuid = pc)
     or exists (select 1 from jsonb_array_elements(j) e where (e->>'id')::uuid in (pf, pfr, pph)) then
    raise exception 'T4: community feed for stranger'; end if;
  if jsonb_array_length(public.following_feed(null, null, 50)) <> 0 then raise exception 'T4: stranger following feed'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  j := public.following_feed(null, null, 50);
  if not exists (select 1 from jsonb_array_elements(j) e where (e->>'id')::uuid = pf)
     or exists (select 1 from jsonb_array_elements(j) e where (e->>'id')::uuid in (pfr, pph)) then
    raise exception 'T4: follower following feed'; end if;
  if jsonb_array_length(public.user_posts(a, null, null, 50)) <> 2 then raise exception 'T4: user_posts for follower'; end if;
  -- Keyset paging: the second page starts after the first.
  j := public.user_posts(a, null, null, 1);
  if jsonb_array_length(public.user_posts(a, (j->0->>'created_at')::timestamptz, (j->0->>'id')::uuid, 50)) <> 1 then
    raise exception 'T4: paging'; end if;

  -- ── T5 Privacy change makes follows dormant, not deleted; switching back restores them ──
  execute 'reset role';
  update public.profiles set profile_visibility = 'friends' where id = a;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  if public.get_post(pf) is not null then raise exception 'T5: dormant follower still sees followers post'; end if;
  if public.get_post(pc) is null then raise exception 'T5: community post should stay visible'; end if;
  if (select count(*) from public.follows where followee_id = a) <> 1 then raise exception 'T5: follow row deleted'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  begin perform public.follow_user(a); raise exception 'T5: new follow while not public';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', fr, 'role', 'authenticated')::text, true);
  if public.get_post(pf) is null then raise exception 'T5: friend lost followers post'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if (public.my_followers(100, 0)->0->>'active')::boolean then raise exception 'T5: follower shown active'; end if;
  execute 'reset role';
  update public.profiles set profile_visibility = 'public' where id = a;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  if public.get_post(pf) is null then raise exception 'T5: follow not restored'; end if;

  -- ── T6 Comments: visibility, one level, comments off, notifications, helpful, deletion ──
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  c1 := public.add_comment(pc, 'Elbows look good', null);
  begin perform public.add_comment(pfr, 'sneaky', null); raise exception 'T6: commented on an invisible post';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  begin perform public.add_comment(pc, '  ', null); raise exception 'T6: empty comment';
  exception when others then if sqlerrm <> 'comment_empty' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  r1 := public.add_comment(pc, 'Agree', c1);
  begin perform public.add_comment(pc, 'nested', r1); raise exception 'T6: reply to a reply';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  if (select count(*) from public.comments where post_id = pc) <> 2 then raise exception 'T6: comment direct read'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  if (select count(*) from public.comments where post_id = pfr) <> 0 then raise exception 'T6: comments of invisible post readable'; end if;
  begin perform public.set_comment_helpful(c1, true); raise exception 'T6: non-author marked helpful';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.set_comment_helpful(c1, true);
  if not (select (e->>'helpful')::boolean from jsonb_array_elements(public.get_post(pc)->'comments') e where (e->>'id')::uuid = c1) then
    raise exception 'T6: helpful not shown'; end if;
  c2 := public.create_post(gen_random_uuid(), 'no comments here', null, 'community', false, false);
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  begin perform public.add_comment(c2, 'hello', null); raise exception 'T6: comments off ignored';
  exception when others then if sqlerrm <> 'comments_off' then raise; end if; end;
  execute 'reset role';
  if (select count(*) from public.notifications where recipient_id = a and type = 'post_comment' and post_id = pc) <> 1
     or (select count(*) from public.notifications where recipient_id = s and type = 'comment_reply') <> 1
     or (select count(*) from public.notifications where recipient_id = s and type = 'comment_helpful') <> 1 then
    raise exception 'T6: comment notifications'; end if;
  execute 'set local role authenticated';
  -- Deleting a comment with a reply leaves a placeholder with no text and no author.
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  perform public.delete_comment(c1);
  select (e->>'deleted')::boolean and e->>'body' is null and e->'author' = 'null'::jsonb into ok
  from jsonb_array_elements(public.get_post(pc)->'comments') e where (e->>'id')::uuid = c1;
  if not coalesce(ok, false) then raise exception 'T6: placeholder'; end if;
  if (select author_id from public.comments where id = c1) is not null then raise exception 'T6: placeholder keeps author'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  begin perform public.delete_comment(c1); raise exception 'T6: deleted someone else''s comment';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform public.delete_comment(r1);
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  if jsonb_array_length(public.get_post(pc)->'comments') <> 0 then raise exception 'T6: orphan placeholder still shown'; end if;

  -- ── T7 Blocks: follows end both ways, posts and comments hidden both ways ──
  perform set_config('request.jwt.claims', json_build_object('sub', bl, 'role', 'authenticated')::text, true);
  perform public.follow_user(a);
  c1 := public.add_comment(pc, 'comment before the block', null);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.block_user(bl);
  if exists (select 1 from public.comments where id = c1) then raise exception 'T7: author still sees blocked person''s comment'; end if;
  if (public.get_post(pc)->>'comment_count')::int <> 0 then raise exception 'T7: comment count includes blocked'; end if;
  execute 'reset role';
  if exists (select 1 from public.follows where follower_id = bl and followee_id = a) then raise exception 'T7: follow survived block'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', bl, 'role', 'authenticated')::text, true);
  if public.get_post(pc) is not null then raise exception 'T7: blocked sees post'; end if;
  if exists (select 1 from jsonb_array_elements(public.community_feed(null, null, 50)) e where (e->>'id')::uuid = pc) then
    raise exception 'T7: blocked sees post in feed'; end if;
  begin perform public.follow_user(a); raise exception 'T7: blocked can follow';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  begin perform public.add_comment(pc, 'again', null); raise exception 'T7: blocked can comment';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  if public.follow_state(a) is not null then raise exception 'T7: follow_state across a block'; end if;

  -- ── T8 Reports and moderation ──
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  c1 := public.add_comment(pc, 'reportable comment', null);
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  perform public.submit_report('post', pc, 'spam', null);
  perform public.submit_report('comment', c1, 'harassment', 'not nice');
  begin perform public.submit_report('post', pc, 'spam', null); raise exception 'T8: double report';
  exception when others then if sqlerrm <> 'already_reported' then raise; end if; end;
  begin perform public.submit_report('post', pfr, 'spam', null); raise exception 'T8: reported an invisible post';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform public.submit_report('post', pc, 'spam', null); raise exception 'T8: reported own post';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  begin perform public.mod_reports(); raise exception 'T8: non-moderator read reports';
  exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;
  begin perform public.mod_resolve_reports('post', pc, 'remove_post'); raise exception 'T8: non-moderator removed post';
  exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  j := public.mod_reports();
  if not exists (select 1 from jsonb_array_elements(j) e where e->>'target_type' = 'post' and e->'target'->>'body' = 'community post')
     or not exists (select 1 from jsonb_array_elements(j) e where e->>'target_type' = 'comment' and e->'target'->>'body' = 'reportable comment') then
    raise exception 'T8: moderator queue'; end if;
  begin perform public.mod_resolve_reports('post', pc, 'remove_comment'); raise exception 'T8: wrong action accepted';
  exception when others then if sqlerrm <> 'invalid_report' then raise; end if; end;
  perform public.mod_resolve_reports('comment', c1, 'remove_comment');
  perform public.mod_resolve_reports('post', pc, 'remove_post');
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  if public.get_post(pc) is not null then raise exception 'T8: removed post visible'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  j := public.get_post(pc);
  if j is null or not (j->>'removed')::boolean or j->>'body' is not null then raise exception 'T8: author view of removed post'; end if;
  begin perform public.add_comment(pc, 'on removed', null); raise exception 'T8: commented on removed post';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  execute 'reset role';
  if exists (select 1 from public.comments where id = c1) then raise exception 'T8: removed comment kept'; end if;
  if exists (select 1 from public.reports where target_id in (pc, c1) and status = 'open') then raise exception 'T8: reports still open'; end if;
  execute 'set local role authenticated';

  -- ── T9 Account deletion: comments go; a placeholder (no author, no text) stays only under others' replies ──
  perform set_config('request.jwt.claims', json_build_object('sub', fr, 'role', 'authenticated')::text, true);
  c1 := public.add_comment(pfr, 'will get a reply', null);
  c2 := public.add_comment(pfr, 'no replies', null);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  r1 := public.add_comment(pfr, 'reply from the author', c1);
  perform set_config('request.jwt.claims', json_build_object('sub', fr, 'role', 'authenticated')::text, true);
  perform public.prepare_community_deletion();
  execute 'reset role';
  if exists (select 1 from public.comments where author_id = fr) then raise exception 'T9: comments left with author'; end if;
  if exists (select 1 from public.comments where id = c2) then raise exception 'T9: comment without replies kept'; end if;
  if not exists (select 1 from public.comments where id = c1 and body is null and author_id is null and deleted_at is not null) then
    raise exception 'T9: placeholder'; end if;
  if not exists (select 1 from public.comments where id = r1 and body = 'reply from the author') then raise exception 'T9: reply lost'; end if;
  -- Backstop: deleting the profile cascades whatever the cleanup missed.
  if (select confdeltype from pg_constraint where conrelid = 'public.comments'::regclass and conname = 'comments_author_id_fkey') <> 'c' then
    raise exception 'T9: author FK is not cascade'; end if;

  -- ── T10 Deleting a post removes its comments and notifications ──
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  begin perform public.delete_post(pf); raise exception 'T10: deleted someone else''s post';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.delete_post(pfr);
  execute 'reset role';
  if exists (select 1 from public.comments where post_id = pfr) or exists (select 1 from public.notifications where post_id = pfr) then
    raise exception 'T10: leftovers'; end if;

  -- ── T11 Every new function: search_path pinned; internal ones not executable by clients ──
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.prosecdef
    and p.proname in ('_follows', '_can_view_post', '_can_view_post_id', 'can_view_post', 'can_view_post_id', '_block_drops_follows',
      '_community_rate_limit', 'follow_user', 'unfollow_user', 'remove_follower', 'my_followers', 'follow_state', 'create_post',
      'delete_post', 'add_comment', '_remove_comment', 'delete_comment', 'set_comment_helpful', '_post_json', 'community_feed',
      'following_feed', 'user_posts', 'get_post', 'prepare_community_deletion', 'submit_report', 'mod_reports',
      'mod_resolve_reports', '_visible_notifications', 'get_notifications')
    and not coalesce(p.proconfig @> array['search_path=""'], false);
  if n <> 0 then raise exception 'T11: % functions without search_path=""', n; end if;
  if has_function_privilege('authenticated', 'public._can_view_post(uuid, uuid, public.post_audience, timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'public._follows(uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public._remove_comment(uuid)', 'execute')
     or has_function_privilege('anon', (select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'create_post'), 'execute')
     or has_function_privilege('anon', 'public.community_feed(timestamptz, uuid, integer)', 'execute') then
    raise exception 'T11: grants'; end if;
  if not has_function_privilege('authenticated', (select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'create_post'), 'execute') then
    raise exception 'T11: create_post not granted'; end if;

  raise notice 'milestone1: all passed';
end;
$$;
