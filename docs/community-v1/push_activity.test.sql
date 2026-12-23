-- Access test for push_activity.sql. ALWAYS rolled back; run only through scripts/staging-sql-test.mjs.
create function pg_temp.act_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true)
$$;
-- What would be sent after this person's last action, as "type:number of devices".
create function pg_temp.took(p uuid) returns text language sql as $$
  select coalesce(string_agg((c->>'type') || ':' || jsonb_array_length(c->'devices'), ',' order by c->>'type'), '') from jsonb_array_elements(public.claim_activity_push(p)) c
$$;
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000c2f01'; -- the one being told, two devices
  b uuid := '00000000-0000-4000-8000-0000000c2f02';
  c uuid := '00000000-0000-4000-8000-0000000c2f03';
  d uuid := '00000000-0000-4000-8000-0000000c2f04';
  post uuid; com uuid; j jsonb; t text; i int;
begin
  insert into auth.users (id, email) select id, 'cq' || right(id::text, 2) || '@example.com' from unnest(array[a, b, c, d]) id;
  update public.profiles set username = 'cqm_' || right(id::text, 2), profile_visibility = 'public', created_at = now() - interval '3 days' where id in (a, b, c, d);
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    select a, 'https://fcm.googleapis.com/fcm/send/act' || x, repeat('B', 87), repeat('a', 22) from generate_series(1, 2) x;
  insert into public.posts (author_id, body, audience, client_id) values (a, 'hello', 'community', gen_random_uuid()) returning id into post;

  -- P1 Server only
  execute 'set local role authenticated'; perform pg_temp.act_as(b);
  begin perform public.claim_activity_push(b); raise exception 'P1: callable'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.push_log; raise exception 'P1: readable'; exception when insufficient_privilege then null; end;

  -- P2 Friend request: a's devices, once. Cancelled and sent again: quiet
  perform public.send_friend_request(a); execute 'reset role';
  j := public.claim_activity_push(b);
  if jsonb_array_length(j) <> 1 or j->0->>'type' <> 'friend_request' or j->0->>'username' <> 'cqm_02' or jsonb_array_length(j->0->'devices') <> 2 then raise exception 'P2: %', j; end if;
  if pg_temp.took(b) <> '' then raise exception 'P2: twice'; end if;
  execute 'set local role authenticated';
  perform public.cancel_friend_request((select id from public.friendships where requester_id = b and addressee_id = a));
  perform public.send_friend_request(a); execute 'reset role';
  if pg_temp.took(b) <> '' then raise exception 'P2: again after cancelling'; end if;

  -- P3 Accepting tells the one who asked (who has no devices), not a
  execute 'set local role authenticated'; perform pg_temp.act_as(a);
  perform public.respond_friend_request((select id from public.friendships where requester_id = b and addressee_id = a), true); execute 'reset role';
  t := pg_temp.took(a); if t <> 'friend_accepted:0' then raise exception 'P3: %', t; end if;

  -- P4 Follow; unfollowed before sending: nothing; follow loop: once
  execute 'set local role authenticated'; perform pg_temp.act_as(c); perform public.follow_user(a); perform public.unfollow_user(a); execute 'reset role';
  if pg_temp.took(c) <> '' then raise exception 'P4: unfollowed'; end if;
  execute 'set local role authenticated'; perform public.follow_user(a); execute 'reset role';
  t := pg_temp.took(c); if t <> 'new_follower:2' then raise exception 'P4: %', t; end if;
  delete from public.notifications where actor_id = c;
  execute 'set local role authenticated'; perform public.unfollow_user(a); perform public.follow_user(a); execute 'reset role';
  if pg_temp.took(c) <> '' then raise exception 'P4: loop'; end if;

  -- P5 Comment: never its words. Your own post, a deleted comment, one already read: nothing. A reply tells the commenter
  execute 'set local role authenticated'; com := public.add_comment(post, 'rude words'); execute 'reset role';
  j := public.claim_activity_push(c);
  if jsonb_array_length(j) <> 1 or j->0->>'type' <> 'post_comment' or j->0->>'post_id' <> post::text or j::text like '%rude%' then raise exception 'P5: %', j; end if;
  execute 'set local role authenticated'; perform pg_temp.act_as(a); perform public.add_comment(post, 'own'); execute 'reset role';
  if pg_temp.took(a) <> '' then raise exception 'P5: own post'; end if;
  execute 'set local role authenticated'; perform public.add_comment(post, 'reply', com); execute 'reset role';
  t := pg_temp.took(a); if t <> 'comment_reply:0' then raise exception 'P5: reply %', t; end if;
  execute 'set local role authenticated'; perform pg_temp.act_as(c); perform public.delete_comment(public.add_comment(post, 'oops')); execute 'reset role';
  if pg_temp.took(c) <> '' then raise exception 'P5: deleted'; end if;
  execute 'set local role authenticated'; perform public.add_comment(post, 'seen'); execute 'reset role';
  update public.notifications set read_at = now() where actor_id = c;
  if pg_temp.took(c) <> '' then raise exception 'P5: read'; end if;
  execute 'set local role authenticated'; perform public.add_comment(post, 'late'); execute 'reset role';
  update public.notifications set created_at = now() - interval '11 minutes' where actor_id = c;
  if pg_temp.took(c) <> '' then raise exception 'P5: old'; end if;

  -- P6 Comment, delete, comment: six an hour, one was sent above
  for i in 1..8 loop
    execute 'set local role authenticated'; com := public.add_comment(post, 'n' || i); execute 'reset role';
    t := pg_temp.took(c);
    if t <> (case when i <= 5 then 'post_comment:2' else '' end) then raise exception 'P6: % %', i, t; end if;
    delete from public.comments where id = com;
  end loop;

  -- P7 Settings off, or blocked just after: nothing
  update public.user_settings set notify_comments = false, notify_follows = false, notify_friend_requests = false where user_id = a;
  execute 'set local role authenticated'; perform pg_temp.act_as(d);
  perform public.add_comment(post, 'x'); perform public.follow_user(a); perform public.send_friend_request(a); execute 'reset role';
  if pg_temp.took(d) <> '' then raise exception 'P7: settings'; end if;
  update public.user_settings set notify_comments = true where user_id = a;
  execute 'set local role authenticated'; perform public.add_comment(post, 'y'); perform pg_temp.act_as(a); perform public.block_user(d); execute 'reset role';
  if pg_temp.took(d) <> '' then raise exception 'P7: blocked'; end if;

  -- P8 Old log rows go; so do a deleted account's
  update public.push_log set at = now() - interval '3 days' where actor_id = c;
  perform public.claim_activity_push(d);
  if exists (select 1 from public.push_log where actor_id = c) then raise exception 'P8: old'; end if;
  delete from auth.users where id = a;
  if exists (select 1 from public.push_log where recipient_id = a or actor_id = a) then raise exception 'P8: account'; end if;
  if has_function_privilege('anon', 'public.claim_activity_push(uuid)', 'execute') then raise exception 'P8: grants'; end if;
  raise notice 'push_activity: all passed';
end $$;
