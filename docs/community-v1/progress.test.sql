-- Access test for progress.sql. ALWAYS rolled back; run only through scripts/staging-sql-test.mjs.
create function pg_temp.act_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when p is null then '{"role":"authenticated"}' else json_build_object('sub', p, 'role', 'authenticated')::text end, true)
$$;
-- Row, big file, small file. Storage itself answers only the owner (photo_privacy.sql); others see the row, and the app
-- serves them the file with their name on it.
create function pg_temp.sees(p_id uuid, p_path text) returns text language sql as $$
  select concat(
    (select count(*) from public.progress_photos where id = p_id),
    (select count(*) from storage.objects where bucket_id = 'progress-photos' and name = p_path),
    (select count(*) from storage.objects where bucket_id = 'progress-photos' and name = replace(p_path, '.webp', '-s.webp')))
$$;
do $$
declare
  a  uuid := '00000000-0000-4000-8000-0000000c0c01';  -- owner
  fr uuid := '00000000-0000-4000-8000-0000000c0c02';  -- friend
  fo uuid := '00000000-0000-4000-8000-0000000c0c03';  -- follower
  s  uuid := '00000000-0000-4000-8000-0000000c0c04';  -- stranger
  b  uuid := '00000000-0000-4000-8000-0000000c0c05';  -- blocked
  m  uuid := '00000000-0000-4000-8000-0000000c0c06';  -- moderator
  f1 text := a || '/11111111-1111-4111-8111-111111111111.webp';
  f2 text := a || '/22222222-2222-4222-8222-222222222222.webp';
  p uuid; p2 uuid; who uuid; r text; aud text; want text; n int; j jsonb;
begin
  insert into auth.users (id, email) select x, 'cq1' || right(x::text, 2) || '@example.com' from unnest(array[a, fr, fo, s, b, m]) x;
  update public.profiles set username = 'cq1_' || right(id::text, 4), created_at = now() - interval '3 days', profile_visibility = 'public' where id in (a, fr, fo, s, b, m);
  update public.profiles set is_moderator = true where id = m;
  insert into public.friendships (requester_id, addressee_id, status, responded_at) values (a, fr, 'accepted', now());
  insert into public.follows (follower_id, followee_id) values (fo, a);
  insert into public.blocks (blocker_id, blocked_id) values (a, b);
  if (select public from storage.buckets where id = 'progress-photos') then raise exception 'R0: bucket is public'; end if;

  -- R1 Uploads and direct writes
  execute 'set local role authenticated';
  perform pg_temp.act_as(a);
  insert into storage.objects (bucket_id, name) values ('progress-photos', f1), ('progress-photos', replace(f1, '.webp', '-s.webp')),
    ('progress-photos', f2), ('progress-photos', replace(f2, '.webp', '-s.webp'));
  begin insert into storage.objects (bucket_id, name) values ('progress-photos', s || '/33333333-3333-4333-8333-333333333333.webp'); raise exception 'R1: another folder';
  exception when insufficient_privilege then null; end;
  begin insert into storage.objects (bucket_id, name) values ('progress-photos', a || '/x.svg'); raise exception 'R1: odd name';
  exception when insufficient_privilege then null; end;
  begin insert into public.progress_photos (user_id, path, width, height, pose, taken_on) values (a, f1, 1, 1, 'front', current_date); raise exception 'R1: direct insert';
  exception when insufficient_privilege then null; end;

  -- R2 Adding: checks, defaults to Only you, retry-safe
  begin perform public.add_progress_photo(f1, 10, 10, 'top', current_date); raise exception 'R2: pose';
  exception when others then if sqlerrm <> 'invalid_pose' then raise; end if; end;
  begin perform public.add_progress_photo(f1, 10, 10, 'front', current_date + 5); raise exception 'R2: future';
  exception when others then if sqlerrm <> 'invalid_photo_date' then raise; end if; end;
  begin perform public.add_progress_photo(f1, 10, 10, 'front', current_date, 'community'); raise exception 'R2: unconfirmed';
  exception when others then if sqlerrm <> 'confirm_photo_audience' then raise; end if; end;
  begin perform public.add_progress_photo(f1, 10, 10, 'front', current_date, 'followers'); raise exception 'R2: unconfirmed followers';
  exception when others then if sqlerrm <> 'confirm_photo_audience' then raise; end if; end;
  begin perform public.add_progress_photo(a || '/99999999-9999-4999-8999-999999999999.webp', 10, 10, 'front', current_date); raise exception 'R2: missing file';
  exception when others then if sqlerrm <> 'photo_missing' then raise; end if; end;
  perform pg_temp.act_as(s);
  begin perform public.add_progress_photo(f1, 10, 10, 'front', current_date); raise exception 'R2: stolen file';
  exception when others then if sqlerrm <> 'photo_missing' then raise; end if; end;
  perform pg_temp.act_as(a);
  p := public.add_progress_photo(f1, 1200, 1600, 'front', current_date - 30);
  if public.add_progress_photo(f1, 1200, 1600, 'front', current_date - 30) <> p then raise exception 'R2: retry made another'; end if;
  if (select audience from public.progress_photos where id = p) is not null then raise exception 'R2: not Only you'; end if;
  p2 := public.add_progress_photo(f2, 1200, 1600, 'back', current_date);

  -- R3 Who sees it at every audience, and back again: row, file and small copy together
  foreach aud in array array['only', 'friends', 'followers', 'community', 'only'] loop
    perform pg_temp.act_as(a);
    perform public.update_progress_photo(p, 'front', current_date - 30, nullif(aud, 'only')::public.post_audience, true);
    foreach who in array array[a, fr, fo, s, b, m, null] loop
      perform pg_temp.act_as(who);
      r := pg_temp.sees(p, f1);
      want := case when who = a then '111' when (who = fr and aud <> 'only') or (who = fo and aud in ('followers', 'community'))
                     or (who in (s, m) and aud = 'community') then '100' else '000' end;
      if r <> want then raise exception 'R3: % at % saw %, wanted %', coalesce(right(who::text, 2), 'nobody'), aud, r, want; end if;
      if who is distinct from a and pg_temp.sees(p2, f2) <> '000' then raise exception 'R3: the other photo leaked to %', who; end if;
    end loop;
  end loop;
  execute 'set local role anon';
  begin perform 1 from public.progress_photos; raise exception 'R3: anon table'; exception when insufficient_privilege then null; end;
  if exists (select 1 from storage.objects where bucket_id = 'progress-photos') then raise exception 'R3: anon file'; end if;
  execute 'set local role authenticated';

  -- R4 Only the owner changes or deletes; widening needs the confirmation, correcting a date doesn't
  perform pg_temp.act_as(a);
  begin perform public.update_progress_photo(p, 'front', current_date, 'followers'); raise exception 'R4: unconfirmed';
  exception when others then if sqlerrm <> 'confirm_photo_audience' then raise; end if; end;
  perform public.update_progress_photo(p, 'front', current_date, 'followers', true);
  perform public.update_progress_photo(p, 'side', current_date - 1, 'followers');
  begin perform public.update_progress_photo(p, 'side', current_date - 1, 'community'); raise exception 'R4: wider unconfirmed';
  exception when others then if sqlerrm <> 'confirm_photo_audience' then raise; end if; end;
  perform pg_temp.act_as(fr);
  begin perform public.update_progress_photo(p, 'front', current_date, null); raise exception 'R4: friend edited';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  begin perform public.delete_progress_photo(p); raise exception 'R4: friend deleted';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  -- (Storage's own guard against direct deletes is off for this line, so the policy is what stops a friend.)
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'progress-photos' and name = f1;
  perform set_config('storage.allow_delete_query', 'false', true);
  -- A follow is dormant while the profile isn't public.
  execute 'reset role';
  update public.profiles set profile_visibility = 'private' where id = a;
  execute 'set local role authenticated';
  perform pg_temp.act_as(fo);
  if pg_temp.sees(p, f1) <> '000' then raise exception 'R4: dormant follower'; end if;
  perform pg_temp.act_as(fr);
  if pg_temp.sees(p, f1) <> '100' then raise exception 'R4: friend lost it'; end if;
  perform pg_temp.act_as(a);
  if pg_temp.sees(p, f1) <> '111' then raise exception 'R4: friend deleted the file'; end if;

  -- R5 Reports: only what you can see, never your own; the moderator only while it's open
  perform pg_temp.act_as(s);
  begin perform public.submit_report('progress_photo', p, 'inappropriate', null); raise exception 'R5: reported unseen';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform pg_temp.act_as(a);
  begin perform public.submit_report('progress_photo', p, 'inappropriate', null); raise exception 'R5: reported own';
  exception when others then if sqlerrm <> 'not_found' then raise; end if; end;
  perform pg_temp.act_as(m);
  if pg_temp.sees(p, f1) <> '000' then raise exception 'R5: moderator without report'; end if;
  perform pg_temp.act_as(fr);
  perform public.submit_report('progress_photo', p, 'inappropriate', null);
  perform pg_temp.act_as(m);
  if pg_temp.sees(p, f1) <> '100' or pg_temp.sees(p2, f2) <> '000' then raise exception 'R5: moderator with report'; end if;
  select x into j from jsonb_array_elements(public.mod_reports()) x where x->>'target_id' = p::text;
  if j->'target'->>'username' is null then raise exception 'R5: queue %', j; end if;
  perform public.mod_resolve_reports('progress_photo', p, 'dismiss');
  if pg_temp.sees(p, f1) <> '000' then raise exception 'R5: moderator after dismiss'; end if;
  perform pg_temp.act_as(fr);
  perform public.submit_report('progress_photo', p, 'inappropriate', null);
  perform pg_temp.act_as(m);
  begin perform public.mod_resolve_reports('progress_photo', p, 'remove_post'); raise exception 'R5: wrong action';
  exception when others then if sqlerrm <> 'invalid_report' then raise; end if; end;
  perform public.mod_resolve_reports('progress_photo', p, 'remove_progress_photo');
  perform pg_temp.act_as(fr);
  if pg_temp.sees(p, f1) <> '000' then raise exception 'R5: removed photo readable'; end if;

  -- R6 Clean-up, deletion and grants
  perform pg_temp.act_as(a);
  if cardinality(public.my_progress_photo_paths()) <> 4 then raise exception 'R6: my paths'; end if;
  execute 'reset role';
  update storage.objects set created_at = now() - interval '2 hours' where bucket_id = 'progress-photos' and split_part(name, '/', 1) = a::text;
  select count(*) into n from unnest(public.progress_photo_orphans()) x where x like a || '/%';
  if n <> 2 then raise exception 'R6: orphans %', n; end if;
  execute 'set local role authenticated';
  if public.delete_progress_photo(p2) <> f2 then raise exception 'R6: delete'; end if;
  execute 'reset role';
  if has_function_privilege('authenticated', 'public.progress_photo_orphans()', 'execute')
     or has_function_privilege('authenticated', 'public._can_view_progress_photo(uuid, uuid, public.post_audience)', 'execute')
     or has_function_privilege('anon', 'public.add_progress_photo(text, integer, integer, text, date, public.post_audience, boolean)', 'execute')
     or has_function_privilege('anon', 'public.submit_report(text, uuid, text, text)', 'execute')
     or not has_function_privilege('service_role', 'public.progress_photo_orphans()', 'execute') then raise exception 'R6: grants'; end if;
  select count(*) into n from pg_proc q where q.pronamespace = 'public'::regnamespace
    and (q.proname like '%progress_photo%' or q.proname like '%progress_file%') and (not q.prosecdef or not coalesce(q.proconfig @> array['search_path=""'], false));
  if n <> 0 then raise exception 'R6: search_path or definer'; end if;
  raise notice 'progress: all passed';
end;
$$;
