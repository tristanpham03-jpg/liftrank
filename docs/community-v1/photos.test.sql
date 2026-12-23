-- Access test for photos.sql. ALWAYS rolled back; run only through scripts/staging-sql-test.mjs.
do $$
declare
  a  uuid := '00000000-0000-4000-8000-0000000c0b01';  -- author
  fr uuid := '00000000-0000-4000-8000-0000000c0b02';  -- friend of a
  s  uuid := '00000000-0000-4000-8000-0000000c0b03';  -- stranger
  m  uuid := '00000000-0000-4000-8000-0000000c0b04';  -- moderator
  f1 text := a || '/11111111-1111-4111-8111-111111111111.webp';
  f2 text := a || '/22222222-2222-4222-8222-222222222222.jpg';
  f3 text := a || '/33333333-3333-4333-8333-333333333333.jpg';
  fs text := s || '/44444444-4444-4444-8444-444444444444.jpg';
  pf uuid; pc uuid; j jsonb; n int;
begin
  insert into auth.users (id, email) values (a, 'cp1a@example.com'), (fr, 'cp1fr@example.com'), (s, 'cp1s@example.com'), (m, 'cp1m@example.com');
  update public.profiles set username = 'cp1_' || right(id::text, 4), created_at = now() - interval '3 days' where id in (a, fr, s, m);
  update public.profiles set is_moderator = true where id = m;
  insert into public.friendships (requester_id, addressee_id, status, responded_at) values (a, fr, 'accepted', now());
  if (select public from storage.buckets where id = 'post-photos') then raise exception 'P0: bucket is public'; end if;

  -- P1 Uploads: own folder only, right kinds of name
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into storage.objects (bucket_id, name) values ('post-photos', f1), ('post-photos', f2), ('post-photos', f3);
  begin insert into storage.objects (bucket_id, name) values ('post-photos', fs); raise exception 'P1: wrote into another folder';
  exception when insufficient_privilege then null; end;
  begin insert into storage.objects (bucket_id, name) values ('post-photos', a || '/evil.svg'); raise exception 'P1: odd name accepted';
  exception when insufficient_privilege then null; end;
  begin insert into public.post_photos (post_id, position, path, width, height) values (gen_random_uuid(), 0, f1, 1, 1); raise exception 'P1: direct row insert';
  exception when insufficient_privilege then null; end;

  -- P2 Posting: someone else's file, missing file, too many, physique still confirmed; photo-only is fine
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  begin perform public.create_post(gen_random_uuid(), 'stolen', null, 'community', true, false, jsonb_build_array(jsonb_build_object('path', f1, 'width', 10, 'height', 10)));
    raise exception 'P2: used another person''s photo';
  exception when others then if sqlerrm <> 'photo_missing' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform public.create_post(gen_random_uuid(), 'x', null, 'friends', true, false, jsonb_build_array(jsonb_build_object('path', a || '/99999999-9999-4999-8999-999999999999.jpg', 'width', 10, 'height', 10)));
    raise exception 'P2: missing file accepted';
  exception when others then if sqlerrm <> 'photo_missing' then raise; end if; end;
  begin perform public.create_post(gen_random_uuid(), 'x', null, 'friends', true, false, '[{},{},{},{},{}]'); raise exception 'P2: five photos';
  exception when others then if sqlerrm <> 'too_many_photos' then raise; end if; end;
  begin perform public.create_post(gen_random_uuid(), null, 'physique', 'community', true, false, jsonb_build_array(jsonb_build_object('path', f1, 'width', 10, 'height', 10)));
    raise exception 'P2: physique unconfirmed';
  exception when others then if sqlerrm <> 'confirm_audience' then raise; end if; end;
  begin perform public.create_post(gen_random_uuid(), ' ', null, 'friends'); raise exception 'P2: empty post';
  exception when others then if sqlerrm <> 'post_empty' then raise; end if; end;
  pf := public.create_post(gen_random_uuid(), null, null, 'friends', true, false,
    jsonb_build_array(jsonb_build_object('path', f1, 'width', 1200, 'height', 1600), jsonb_build_object('path', f2, 'width', 1600, 'height', 900)));
  begin perform public.create_post(gen_random_uuid(), 'again', null, 'friends', true, false, jsonb_build_array(jsonb_build_object('path', f1, 'width', 10, 'height', 10)));
    raise exception 'P2: photo reused';
  exception when others then if sqlerrm <> 'photo_missing' then raise; end if; end;
  pc := public.create_post(gen_random_uuid(), 'for everyone', null, 'community', true, false, jsonb_build_array(jsonb_build_object('path', f3, 'width', 10, 'height', 10)));

  -- P3 A friends-only photo: friend yes, stranger and moderator (no report) no — file, row and post alike
  perform set_config('request.jwt.claims', json_build_object('sub', fr, 'role', 'authenticated')::text, true);
  j := public.get_post(pf);
  if jsonb_array_length(j->'photos') <> 2 or j->'photos'->0->>'path' <> f1 then raise exception 'P3: friend photos %', j; end if;
  if (select count(*) from storage.objects where bucket_id = 'post-photos' and name in (f1, f2)) <> 2 then raise exception 'P3: friend cannot read files'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  if public.get_post(pf) is not null then raise exception 'P3: stranger post'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'post-photos' and name in (f1, f2)) then raise exception 'P3: stranger file'; end if;
  if exists (select 1 from public.post_photos where post_id = pf) then raise exception 'P3: stranger row'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'post-photos' and name = f3) then raise exception 'P3: community file hidden'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  if exists (select 1 from storage.objects where bucket_id = 'post-photos' and name = f1) then raise exception 'P3: moderator without report'; end if;

  -- P4 Reported: the moderator can look; removing the post takes the photos away from everyone else
  perform set_config('request.jwt.claims', json_build_object('sub', fr, 'role', 'authenticated')::text, true);
  perform public.submit_report('post', pf, 'inappropriate', null);
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  if not exists (select 1 from storage.objects where bucket_id = 'post-photos' and name = f1) then raise exception 'P4: moderator cannot see reported photo'; end if;
  perform public.mod_resolve_reports('post', pf, 'remove_post');
  perform set_config('request.jwt.claims', json_build_object('sub', fr, 'role', 'authenticated')::text, true);
  if exists (select 1 from storage.objects where bucket_id = 'post-photos' and name = f1) then raise exception 'P4: removed photo readable'; end if;

  -- P5 Blocking hides photos
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.block_user(s);
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  if exists (select 1 from storage.objects where bucket_id = 'post-photos' and name = f3) then raise exception 'P5: blocked viewer reads file'; end if;

  -- P6 Clean-up and grants
  execute 'reset role';
  if exists (select 1 from public.post_photos where post_id = pf) then raise exception 'P6: rows left on removed post'; end if;
  update storage.objects set created_at = now() - interval '2 hours' where bucket_id = 'post-photos' and name in (f1, f3);
  if not (f1 = any (public.post_photo_orphans())) or f3 = any (public.post_photo_orphans()) then raise exception 'P6: orphans'; end if;
  if has_function_privilege('authenticated', 'public.post_photo_orphans()', 'execute')
     or has_function_privilege('anon', 'public.can_read_post_photo(text)', 'execute')
     or has_function_privilege('authenticated', 'public._post_json(uuid, uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.post_photo_orphans()', 'execute') then raise exception 'P6: grants'; end if;
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
    and p.proname in ('can_view_post_photos', 'can_read_post_photo', 'can_upload_post_photo', '_removed_post_drops_photos', 'create_post', '_post_json', 'my_post_photo_paths', 'post_photo_orphans')
    and not coalesce(p.proconfig @> array['search_path=""'], false);
  if n <> 0 then raise exception 'P6: search_path'; end if;
  raise notice 'photos: all passed';
end;
$$;
