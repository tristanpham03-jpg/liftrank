-- Access test for messages.sql. ALWAYS rolled back; run only through scripts/staging-sql-test.mjs.
create function pg_temp.act_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when p is null then '{"role":"authenticated"}' else json_build_object('sub', p, 'role', 'authenticated')::text end, true)
$$;
-- Sends as someone; returns 'ok' or the error.
create function pg_temp.say(p_from uuid, p_to uuid, p_body text, p_client uuid default null) returns text language plpgsql as $$
begin
  perform pg_temp.act_as(p_from);
  perform public.send_message(p_to, coalesce(p_client, gen_random_uuid()), p_body);
  return 'ok';
exception when others then return sqlerrm;
end $$;
create function pg_temp.want(p_label text, p_got text, p_want text) returns void language plpgsql as $$
begin if p_got is distinct from p_want then raise exception '%: got %, wanted %', p_label, p_got, p_want; end if; end $$;
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000c0f01';
  fr uuid := '00000000-0000-4000-8000-0000000c0f02';  -- friend of a
  s uuid := '00000000-0000-4000-8000-0000000c0f03';   -- stranger
  t uuid := '00000000-0000-4000-8000-0000000c0f04';   -- another stranger
  m uuid := '00000000-0000-4000-8000-0000000c0f05';   -- moderator
  nw uuid := '00000000-0000-4000-8000-0000000c0f06';  -- account made today
  k uuid := gen_random_uuid(); c1 uuid; c2 uuid; mid uuid; j jsonb; n int; x uuid;
begin
  insert into auth.users (id, email) select id, 'cf' || right(id::text, 2) || '@example.com' from unnest(array[a, fr, s, t, m, nw]) id;
  update public.profiles set username = 'cfm_' || right(id::text, 2), created_at = now() - interval '3 days', profile_visibility = 'private' where id in (a, fr, s, t, m, nw);
  update public.profiles set is_moderator = true where id = m;
  update public.profiles set created_at = now() where id = nw;
  insert into public.friendships (requester_id, addressee_id, status, responded_at) values (a, fr, 'accepted', now());
  execute 'set local role authenticated';

  -- M1 Friends: straight away, both ways; a retried Send is one message
  perform pg_temp.want('M1', pg_temp.say(a, fr, 'hi', k), 'ok');
  perform pg_temp.want('M1 retry', pg_temp.say(a, fr, 'hi', k), 'ok');
  perform pg_temp.want('M1 back', pg_temp.say(fr, a, 'hey'), 'ok');
  j := public.get_chat(a);
  if jsonb_array_length(j->'messages') <> 2 or j->'chat'->>'status' <> 'accepted' then raise exception 'M1: %', j; end if;
  c1 := (j->'chat'->>'id')::uuid;
  perform pg_temp.want('M1 empty', pg_temp.say(a, fr, E' \n '), 'message_empty');
  perform pg_temp.want('M1 long', pg_temp.say(a, fr, repeat('x', 2001)), 'message_too_long');
  perform pg_temp.want('M1 self', pg_temp.say(a, a, 'me'), 'invalid_request');

  -- M2 A stranger: one message, waiting apart; answering opens it
  perform pg_temp.want('M2', pg_temp.say(s, a, 'can I ask about your split?'), 'ok');
  perform pg_temp.want('M2 second', pg_temp.say(s, a, 'hello??'), 'message_request_waiting');
  perform pg_temp.act_as(a);
  if jsonb_array_length(public.my_chats(true)) <> 1 or public.my_chats(false) @> jsonb_build_array(jsonb_build_object('person', jsonb_build_object('id', s))) then raise exception 'M2: request placement'; end if;
  if public.unread_chats() <> 2 then raise exception 'M2: unread %', public.unread_chats(); end if;
  c2 := (public.my_chats(true)->0->>'id')::uuid;
  perform public.read_chat(c2); perform public.read_chat(c1);
  if public.unread_chats() <> 0 then raise exception 'M2: read'; end if;
  perform pg_temp.act_as(s);
  begin perform public.accept_chat(c2); raise exception 'M2: accepted own request'; exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform pg_temp.want('M2 answer', pg_temp.say(a, s, 'sure'), 'ok');
  perform pg_temp.want('M2 open', pg_temp.say(s, a, 'thanks'), 'ok');

  -- M3 Declined: closed for the asker, who sees only "waiting"; the decliner can start it, and it opens
  perform pg_temp.want('M3', pg_temp.say(t, a, 'yo'), 'ok');
  perform pg_temp.act_as(a);
  x := (public.my_chats(true)->0->>'id')::uuid;
  perform public.decline_chat(x);
  if public.my_chats(true) <> '[]' or public.unread_chats() <> 1 then raise exception 'M3: still listed'; end if;
  perform pg_temp.want('M3 again', pg_temp.say(t, a, 'yo'), 'message_request_waiting');
  perform pg_temp.act_as(t);  -- (a refused send undoes the sign-in inside say)
  j := public.my_chats();
  if j->0->>'status' <> 'pending' or (select count(*) from jsonb_array_elements(j)) <> 1 then raise exception 'M3: decline visible %', j; end if;
  perform pg_temp.want('M3 change of mind', pg_temp.say(a, t, 'ok, hi'), 'ok');
  if jsonb_array_length(public.get_chat(t)->'messages') <> 1 then raise exception 'M3: declined message came back'; end if;
  perform pg_temp.want('M3 open', pg_temp.say(t, a, 'hi!'), 'ok');

  -- M4 Nobody else reads it, by any route; the chats table isn't readable at all
  foreach x in array array[t, m, null::uuid] loop
    perform pg_temp.act_as(x);
    if exists (select 1 from public.messages where chat_id in (c1, c2)) then raise exception 'M4: % read a chat', x; end if;
    if x is not null and (select public.get_chat(s)->'messages') <> '[]' then raise exception 'M4: get_chat'; end if;
  end loop;
  if public.my_chats() <> '[]' or public.unread_chats() <> 0 or public.get_chat(a) is not null then raise exception 'M4: signed out'; end if;
  begin perform 1 from public.chats; raise exception 'M4: chats readable'; exception when insufficient_privilege then null; end;
  begin perform reported_body from public.messages; raise exception 'M4: reported copy readable'; exception when insufficient_privilege then null; end;
  begin insert into public.messages (chat_id, sender_id, client_id, body) values (c1, a, gen_random_uuid(), 'x'); raise exception 'M4: direct write'; exception when insufficient_privilege then null; end;

  -- M5 Reports: only something sent to you; the moderator sees that message alone, even after it's unsent
  perform pg_temp.act_as(s);
  select id into mid from public.messages where chat_id = c2 and sender_id = s order by created_at desc limit 1;
  begin perform public.submit_report('message', mid, 'spam', null); raise exception 'M5: own'; exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform pg_temp.act_as(t);
  begin perform public.submit_report('message', mid, 'spam', null); raise exception 'M5: outsider'; exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform pg_temp.act_as(a);
  perform public.submit_report('message', mid, 'harassment', null);
  begin perform public.unsend_message(mid); raise exception 'M5: unsent another person''s'; exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform pg_temp.act_as(s);
  perform public.unsend_message(mid);
  perform pg_temp.act_as(m);
  select r into j from jsonb_array_elements(public.mod_reports()) r where r->>'target_id' = mid::text;
  if j->'target'->>'body' <> 'thanks' or j::text like '%split%' then raise exception 'M5: queue %', j; end if;
  if exists (select 1 from public.messages) then raise exception 'M5: moderator reads chats'; end if;
  perform public.mod_resolve_reports('message', mid, 'remove_message');
  perform pg_temp.act_as(a);
  if (select body from public.messages where id = mid) is not null then raise exception 'M5: still there'; end if;

  -- M6 Deleting it for yourself: the other keeps theirs; a new message brings back only what's new
  perform public.clear_chat(c1);
  if jsonb_array_length(public.get_chat(fr)->'messages') <> 0 or exists (select 1 from public.messages where chat_id = c1) then raise exception 'M6: not cleared'; end if;
  perform pg_temp.act_as(fr);
  if jsonb_array_length(public.get_chat(a)->'messages') <> 2 then raise exception 'M6: cleared for both'; end if;
  perform pg_temp.want('M6', pg_temp.say(fr, a, 'still there?'), 'ok');
  perform pg_temp.act_as(a);
  if jsonb_array_length(public.get_chat(fr)->'messages') <> 1 then raise exception 'M6: old ones came back'; end if;
  perform pg_temp.act_as(t);
  begin perform public.clear_chat(c1); raise exception 'M6: outsider'; exception when others then if sqlerrm <> 'not_found' then raise; end if; end;

  -- M7 Blocked: hidden from both, no messages either way; back after unblocking
  perform pg_temp.act_as(a);
  perform public.block_user(s);
  perform pg_temp.want('M7 out', pg_temp.say(a, s, 'x'), 'not_found');
  perform pg_temp.want('M7 in', pg_temp.say(s, a, 'x'), 'not_found');
  perform pg_temp.act_as(s);
  if public.get_chat(a) is not null or exists (select 1 from public.messages where chat_id = c2) or public.my_chats() <> '[]' then raise exception 'M7: visible to blocked'; end if;
  perform pg_temp.act_as(a);
  if public.my_chats() @> jsonb_build_array(jsonb_build_object('id', c2)) then raise exception 'M7: visible to blocker'; end if;
  perform public.unblock_user(s);
  if not public.my_chats() @> jsonb_build_array(jsonb_build_object('id', c2)) then raise exception 'M7: gone after unblock'; end if;

  -- M8 Limits: a new account's requests, and messages a minute; becoming friends opens a waiting request
  execute 'reset role';
  insert into auth.users (id, email) select ('00000000-0000-4000-8000-0000000c0f2' || i)::uuid, 'cfx' || i || '@example.com' from generate_series(1, 4) i;
  update public.profiles set username = 'cfx_' || right(id::text, 1) where id in (select ('00000000-0000-4000-8000-0000000c0f2' || i)::uuid from generate_series(1, 4) i);
  execute 'set local role authenticated';
  for i in 1..3 loop perform pg_temp.want('M8', pg_temp.say(nw, ('00000000-0000-4000-8000-0000000c0f2' || i)::uuid, 'hi'), 'ok'); end loop;
  perform pg_temp.want('M8 fourth', pg_temp.say(nw, '00000000-0000-4000-8000-0000000c0f24', 'hi'), 'too_many_message_requests');
  execute 'reset role';
  insert into public.friendships (requester_id, addressee_id, status, responded_at) values (nw, '00000000-0000-4000-8000-0000000c0f21', 'accepted', now());
  execute 'set local role authenticated';
  perform pg_temp.act_as('00000000-0000-4000-8000-0000000c0f21');
  if public.my_chats(true) <> '[]' or public.my_chats()->0->>'status' <> 'accepted' then raise exception 'M8: friends still a request'; end if;
  perform pg_temp.want('M8 friends', pg_temp.say(nw, '00000000-0000-4000-8000-0000000c0f21', 'again'), 'ok');
  n := 0;
  loop exit when pg_temp.say(fr, a, 'spam') <> 'ok' or n > 40; n := n + 1; end loop;
  if n > 20 then raise exception 'M8: % in a minute', n; end if;

  -- M9 Account gone: its chats go; grants
  execute 'reset role';
  delete from auth.users where id = fr;
  if exists (select 1 from public.chats where id = c1) then raise exception 'M9: chat left behind'; end if;
  if has_function_privilege('anon', 'public.send_message(uuid, uuid, text)', 'execute') or has_function_privilege('anon', 'public.get_chat(uuid, integer, timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'public._chat_json(uuid, uuid)', 'execute') or has_function_privilege('authenticated', 'public._in_chat(uuid, uuid)', 'execute')
     or has_table_privilege('anon', 'public.messages', 'select') then raise exception 'M9: grants'; end if;
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false)
    and p.proname in ('_in_chat', 'can_read_message', 'send_message', 'accept_chat', 'decline_chat', 'clear_chat', 'read_chat', 'unsend_message', '_chat_json', 'my_chats', 'get_chat', 'unread_chats', 'submit_report', 'mod_reports', 'mod_resolve_reports');
  if n <> 0 then raise exception 'M9: search_path'; end if;
  raise notice 'messages: all passed';
end;
$$;
