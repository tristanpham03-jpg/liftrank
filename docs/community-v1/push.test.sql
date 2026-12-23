-- Access test for push.sql. ALWAYS rolled back; run only through scripts/staging-sql-test.mjs.
create function pg_temp.act_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when p is null then '{"role":"authenticated"}' else json_build_object('sub', p, 'role', 'authenticated')::text end, true)
$$;
create function pg_temp.save(p_ep text) returns text language plpgsql as $$
begin
  perform public.save_push_subscription(p_ep, repeat('B', 87), repeat('a', 22));
  return 'ok';
exception when others then return sqlerrm;
end $$;
-- Sends as someone, then takes the message for notifying as the server would.
create function pg_temp.say(p_from uuid, p_to uuid, p_body text) returns uuid language plpgsql as $$
begin
  perform pg_temp.act_as(p_from);
  return (public.send_message(p_to, gen_random_uuid(), p_body)->>'id')::uuid;
end $$;
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000c1f01';
  fr uuid := '00000000-0000-4000-8000-0000000c1f02';
  s uuid := '00000000-0000-4000-8000-0000000c1f03';
  t uuid := '00000000-0000-4000-8000-0000000c1f04';
  e1 text := 'https://web.push.apple.com/one'; e2 text := 'https://fcm.googleapis.com/fcm/send/two';
  m uuid; j jsonb; bad text; n int; c uuid;
begin
  insert into auth.users (id, email) select id, 'cp' || right(id::text, 2) || '@example.com' from unnest(array[a, fr, s, t]) id;
  update public.profiles set username = 'cpm_' || right(id::text, 2), created_at = now() - interval '3 days' where id in (a, fr, s, t);
  insert into public.friendships (requester_id, addressee_id, status, responded_at) values (a, fr, 'accepted', now());

  -- N1 Saving: signed in, real push services only; nobody can read the table or call the server's function
  execute 'set local role authenticated';
  perform pg_temp.act_as(null);
  if pg_temp.save(e1) <> 'not_authenticated' then raise exception 'N1: signed out'; end if;
  perform pg_temp.act_as(a);
  if pg_temp.save(e1) <> 'ok' or pg_temp.save(e2) <> 'ok' or pg_temp.save(e1) <> 'ok' then raise exception 'N1: save'; end if;
  foreach bad in array array['http://web.push.apple.com/x', 'https://evil.com/x', 'https://web.push.apple.com.evil.com/x', 'https://evil.com/https://fcm.googleapis.com/x',
      'https://user@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8080/x', 'https://evilpush.apple.com/x', 'https://127.0.0.1/x', null] loop
    if pg_temp.save(bad) <> 'invalid_request' then raise exception 'N1: accepted %', bad; end if;
  end loop;
  begin perform 1 from public.push_subscriptions; raise exception 'N1: readable'; exception when insufficient_privilege then null; end;
  begin perform public.claim_message_push(gen_random_uuid()); raise exception 'N1: callable'; exception when insufficient_privilege then null; end;
  begin perform notified_at from public.messages; raise exception 'N1: notified_at readable'; exception when insufficient_privilege then null; end;

  -- N2 A friend's message: the right person's devices, the words, once only
  m := pg_temp.say(fr, a, 'squat day?');
  execute 'reset role';
  j := public.claim_message_push(m);
  if jsonb_array_length(j->'devices') <> 2 or j->>'body' <> 'squat day?' or j->>'username' <> 'cpm_02' then raise exception 'N2: %', j; end if;
  if public.claim_message_push(m) is not null then raise exception 'N2: twice'; end if;
  -- The other way: that person has no devices, and never sees a's
  execute 'set local role authenticated'; m := pg_temp.say(a, fr, 'yes'); execute 'reset role';
  if jsonb_array_length(public.claim_message_push(m)->'devices') <> 0 then raise exception 'N2: wrong devices'; end if;

  -- N3 Already read, unsent, or old: nothing
  execute 'set local role authenticated'; m := pg_temp.say(fr, a, 'seen'); perform pg_temp.act_as(a);
  select chat_id into c from public.messages where id = m; perform public.read_chat(c); execute 'reset role';
  if public.claim_message_push(m) is not null then raise exception 'N3: read'; end if;
  execute 'set local role authenticated'; m := pg_temp.say(fr, a, 'oops'); perform public.unsend_message(m); execute 'reset role';
  if public.claim_message_push(m) is not null then raise exception 'N3: unsent'; end if;
  execute 'set local role authenticated'; m := pg_temp.say(fr, a, 'late'); execute 'reset role';
  update public.messages set created_at = now() - interval '11 minutes' where id = m;
  if public.claim_message_push(m) is not null then raise exception 'N3: old'; end if;

  -- N4 A request: told, without the stranger's words. Declined or blocked: nothing
  execute 'set local role authenticated'; m := pg_temp.say(s, a, 'rude words'); execute 'reset role';
  j := public.claim_message_push(m);
  if j->>'body' is not null or j->>'username' <> 'cpm_03' or jsonb_array_length(j->'devices') <> 2 or j::text like '%rude%' then raise exception 'N4: request %', j; end if;
  execute 'set local role authenticated'; m := pg_temp.say(t, a, 'hi'); perform pg_temp.act_as(a);
  select chat_id into c from public.messages where id = m; perform public.decline_chat(c); execute 'reset role';
  if public.claim_message_push(m) is not null then raise exception 'N4: declined'; end if;
  execute 'set local role authenticated'; m := pg_temp.say(fr, a, 'before the block'); perform pg_temp.act_as(a); perform public.block_user(fr); execute 'reset role';
  if public.claim_message_push(m) is not null then raise exception 'N4: blocked'; end if;

  -- N5 One account per device; only your own can be removed; ten at most; gone with the account
  execute 'set local role authenticated'; perform pg_temp.act_as(s);
  perform public.remove_push_subscription(e2);
  if pg_temp.save(e1) <> 'ok' then raise exception 'N5: move'; end if;
  execute 'reset role';
  if (select user_id from public.push_subscriptions where endpoint = e1) <> s or (select user_id from public.push_subscriptions where endpoint = e2) <> a then raise exception 'N5: owners'; end if;
  execute 'set local role authenticated'; perform pg_temp.act_as(t);
  for n in 1..12 loop perform pg_temp.save('https://fcm.googleapis.com/fcm/send/n' || n); end loop;
  execute 'reset role';
  if (select count(*) from public.push_subscriptions where user_id = t) <> 10 then raise exception 'N5: cap'; end if;
  execute 'set local role authenticated'; perform public.remove_push_subscription(); execute 'reset role';
  if exists (select 1 from public.push_subscriptions where user_id = t) or not exists (select 1 from public.push_subscriptions where user_id = a) then raise exception 'N5: remove all'; end if;
  delete from auth.users where id = a;
  if exists (select 1 from public.push_subscriptions where endpoint = e2) then raise exception 'N5: account deleted'; end if;
  if has_function_privilege('anon', 'public.save_push_subscription(text, text, text)', 'execute') or has_function_privilege('anon', 'public.remove_push_subscription(text)', 'execute')
    or has_function_privilege('authenticated', 'public.claim_message_push(uuid)', 'execute') then raise exception 'N5: grants'; end if;
  raise notice 'push: all passed';
end $$;
