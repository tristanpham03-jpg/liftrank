-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- SBLift Community — messages between two people. Text only.
--
-- Needs milestone1.sql, progress.sql (report functions) and people.sql.
--   • Friends write to each other straight away. Anyone else sends ONE message, a request, that waits until the other
--     person accepts (or simply answers). (Owner's decision, 2026-12-22.)
--   • Declining keeps the chat closed: the sender can't ask again and isn't told. The person who declined can still
--     start it themselves, and becoming friends opens it.
--   • Blocking hides the chat from both and stops messages at once; unblocking brings it back.
--   • Each person can delete the chat for themselves. Deleting an account deletes its chats for both.
--   • Nobody else can read a chat. A moderator sees only a message someone reported, never the rest.
--   • Writes only through functions; both people can read through row-level security.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  -- One chat per pair: the smaller id first.
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  -- pending: a request waiting for the other person. declined: they said no.
  status text not null check (status in ('pending', 'accepted', 'declined')),
  -- Who wrote first (and so who can't write again while it's pending or declined).
  requested_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  read_a timestamptz not null default '-infinity',
  read_b timestamptz not null default '-infinity',
  -- Deleted for that person: nothing up to this moment is shown to them again.
  cleared_a timestamptz not null default '-infinity',
  cleared_b timestamptz not null default '-infinity',
  unique (user_a, user_b),
  check (user_a < user_b),
  check (requested_by in (user_a, user_b))
);
create index chats_a_idx on public.chats (user_a, last_at desc);
create index chats_b_idx on public.chats (user_b, last_at desc);
create index chats_requested_idx on public.chats (requested_by, created_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  -- Made on the device: a retried Send makes one message.
  client_id uuid not null,
  -- null once the sender (or a moderator) removed it.
  body text check (body is null or char_length(body) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp(),
  removed_at timestamptz,
  -- Copied when someone reports it, so unsending can't hide it from the moderator. Not readable by anyone in the app.
  reported_body text,
  unique (sender_id, client_id),
  check ((removed_at is null) = (body is not null))
);
create index messages_chat_idx on public.messages (chat_id, created_at desc, id desc);
create index messages_sender_idx on public.messages (sender_id, created_at desc);

-- ───────────── Access ─────────────
-- In this chat, and no block either way.
create function public._in_chat(p_user uuid, p_chat uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.chats c
    where c.id = p_chat and p_user in (c.user_a, c.user_b) and not public._blocked(c.user_a, c.user_b))
$$;

-- Since when this person sees messages here (they may have deleted the chat).
create function public.can_read_message(p_chat uuid, p_created_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and public._in_chat(auth.uid(), p_chat) and exists (
    select 1 from public.chats c where c.id = p_chat
      and p_created_at > case when c.user_a = auth.uid() then c.cleared_a else c.cleared_b end)
$$;

alter table public.chats enable row level security;
alter table public.messages enable row level security;
-- The chats table itself isn't readable: its row says whether a request was declined and when the other person read.
revoke all on public.chats, public.messages from anon, authenticated;
grant select (id, chat_id, sender_id, client_id, body, created_at, removed_at) on public.messages to authenticated;
create policy messages_visible on public.messages for select to authenticated using (public.can_read_message(chat_id, created_at));

-- ───────────── Sending ─────────────
create function public.send_message(p_to uuid, p_client_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
  v_c public.chats%rowtype;
  v_m public.messages%rowtype;
  v_friends boolean;
  v_new boolean;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_to is null or p_to = v_uid or p_client_id is null then raise exception 'invalid_request'; end if;
  if v_body = '' then raise exception 'message_empty'; end if;
  if char_length(v_body) > 2000 then raise exception 'message_too_long'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and username is not null) then raise exception 'onboarding_required'; end if;
  -- Missing, not onboarded and blocked answer the same.
  if public._blocked(v_uid, p_to) or not exists (select 1 from public.profiles where id = p_to and username is not null) then
    raise exception 'not_found';
  end if;
  -- One send at a time per person, so the limits below count every one of them. Always before the pair's lock.
  perform pg_advisory_xact_lock(hashtextextended('message-sender:' || v_uid::text, 0));
  -- One at a time per pair, so two first messages at the same moment become one chat.
  perform pg_advisory_xact_lock(hashtextextended('chat:' || least(v_uid, p_to)::text || greatest(v_uid, p_to)::text, 0));

  select * into v_m from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then return jsonb_build_object('chat_id', v_m.chat_id, 'id', v_m.id, 'created_at', v_m.created_at); end if;

  select p.created_at > now() - interval '24 hours' into v_new from public.profiles p where p.id = v_uid;
  if (select count(*) from public.messages where sender_id = v_uid and created_at > now() - interval '1 minute') >= 20
     or (select count(*) from public.messages where sender_id = v_uid and created_at > now() - interval '24 hours') >= (case when v_new then 100 else 1000 end) then
    raise exception 'rate_limited';
  end if;

  v_friends := public._friends(v_uid, p_to);
  select * into v_c from public.chats where user_a = least(v_uid, p_to) and user_b = greatest(v_uid, p_to) for update;
  if not found then
    if not v_friends and (select count(*) from public.chats where requested_by = v_uid and status <> 'accepted' and created_at > now() - interval '24 hours')
         >= (case when v_new then 3 else 15 end) then
      raise exception 'too_many_message_requests';
    end if;
    insert into public.chats (user_a, user_b, status, requested_by)
    values (least(v_uid, p_to), greatest(v_uid, p_to), case when v_friends then 'accepted' else 'pending' end, v_uid)
    returning * into v_c;
  elsif v_c.status <> 'accepted' then
    -- Friends now, or the other person answering: it's open. The one who asked waits (declined looks the same to them).
    if v_friends or v_c.requested_by <> v_uid then
      update public.chats set status = 'accepted' where id = v_c.id;
    else
      raise exception 'message_request_waiting';
    end if;
  end if;

  insert into public.messages (chat_id, sender_id, client_id, body) values (v_c.id, v_uid, p_client_id, v_body) returning * into v_m;
  update public.chats set last_at = v_m.created_at,
    read_a = case when user_a = v_uid then v_m.created_at else read_a end,
    read_b = case when user_b = v_uid then v_m.created_at else read_b end
  where id = v_c.id;
  return jsonb_build_object('chat_id', v_c.id, 'id', v_m.id, 'created_at', v_m.created_at);
end;
$$;

create function public.accept_chat(p_chat uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.chats set status = 'accepted'
  where id = p_chat and auth.uid() in (user_a, user_b) and requested_by <> auth.uid() and status = 'pending' and public._in_chat(auth.uid(), p_chat);
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- Said no: closed, and out of their list. The sender sees no difference.
create function public.decline_chat(p_chat uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.chats set status = 'declined',
    cleared_a = case when user_a = auth.uid() then clock_timestamp() else cleared_a end,
    cleared_b = case when user_b = auth.uid() then clock_timestamp() else cleared_b end
  where id = p_chat and auth.uid() in (user_a, user_b) and requested_by <> auth.uid() and status = 'pending';
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- Deletes the chat for you. The other person keeps theirs; a new message brings it back with only what's new.
create function public.clear_chat(p_chat uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.chats set
    cleared_a = case when user_a = auth.uid() then clock_timestamp() else cleared_a end,
    cleared_b = case when user_b = auth.uid() then clock_timestamp() else cleared_b end
  where id = p_chat and auth.uid() in (user_a, user_b);
  if not found then raise exception 'not_found'; end if;
end;
$$;

create function public.read_chat(p_chat uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.chats set
    read_a = case when user_a = auth.uid() then greatest(read_a, last_at) else read_a end,
    read_b = case when user_b = auth.uid() then greatest(read_b, last_at) else read_b end
  where id = p_chat and auth.uid() in (user_a, user_b)
$$;

-- Unsend: gone for both. The row stays so the chat reads right. (Nothing tells the sender if it was reported.)
create function public.unsend_message(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages set body = null, removed_at = now() where id = p_id and sender_id = auth.uid() and removed_at is null;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- ───────────── Reading ─────────────
-- What you may know about a chat. status for the person who asked is never 'declined' ('pending' instead).
create function public._chat_json(p_viewer uuid, p_chat uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'last_at', c.last_at,
    'status', case when public._friends(c.user_a, c.user_b) then 'accepted' when c.status = 'declined' and c.requested_by = p_viewer then 'pending' else c.status end,
    'mine', c.requested_by = p_viewer,
    'person', jsonb_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_path', p.avatar_path),
    'last', (select jsonb_build_object('body', m.body, 'mine', m.sender_id = p_viewer, 'created_at', m.created_at)
             from public.messages m where m.chat_id = c.id and m.created_at > v.cleared order by m.created_at desc, m.id desc limit 1),
    'unread', (select count(*) from (select 1 from public.messages m
               where m.chat_id = c.id and m.sender_id <> p_viewer and m.removed_at is null and m.created_at > greatest(v.cleared, v.read) limit 100) u))
  from public.chats c
  cross join lateral (select case when c.user_a = p_viewer then c.cleared_a else c.cleared_b end as cleared,
                             case when c.user_a = p_viewer then c.read_a else c.read_b end as read) v
  join public.profiles p on p.id = case when c.user_a = p_viewer then c.user_b else c.user_a end
  where c.id = p_chat and public._in_chat(p_viewer, c.id)
$$;

-- Your chats, newest first. p_requests: only requests waiting for YOUR answer; otherwise everything else.
create function public.my_chats(p_requests boolean default false, p_limit integer default 100)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public._chat_json(auth.uid(), x.id) order by x.last_at desc), '[]'::jsonb)
  from (
    select c.id, c.last_at from public.chats c
    where auth.uid() is not null and auth.uid() in (c.user_a, c.user_b)
      and not public._blocked(c.user_a, c.user_b)
      and c.last_at > case when c.user_a = auth.uid() then c.cleared_a else c.cleared_b end
      and (c.status = 'pending' and c.requested_by <> auth.uid() and not public._friends(c.user_a, c.user_b)) = coalesce(p_requests, false)
    order by c.last_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 200)
  ) x
$$;

-- One chat, found by the other person (there may be none yet), with its newest messages, oldest first.
create function public.get_chat(p_user uuid, p_limit integer default 50, p_before timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'chat', (select public._chat_json(auth.uid(), c.id) from public.chats c where c.user_a = least(auth.uid(), p.id) and c.user_b = greatest(auth.uid(), p.id)),
    'person', jsonb_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_path', p.avatar_path),
    'friends', public._friends(auth.uid(), p.id),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'body', q.body, 'mine', q.sender_id = auth.uid(), 'created_at', q.created_at, 'client_id', case when q.sender_id = auth.uid() then q.client_id end)
        order by q.created_at, q.id)
      from (
        select m.* from public.messages m join public.chats c on c.id = m.chat_id
        where c.user_a = least(auth.uid(), p.id) and c.user_b = greatest(auth.uid(), p.id)
          and m.created_at > case when c.user_a = auth.uid() then c.cleared_a else c.cleared_b end
          and (p_before is null or m.created_at < p_before)
        order by m.created_at desc, m.id desc
        limit least(greatest(coalesce(p_limit, 50), 1), 100)
      ) q), '[]'::jsonb))
  from public.profiles p
  where auth.uid() is not null and p.id = p_user and p.id <> auth.uid() and p.username is not null and not public._blocked(auth.uid(), p.id)
$$;

-- For the badge: chats with something new. Requests count too, but only once each.
create function public.unread_chats()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.chats c
  where auth.uid() is not null and auth.uid() in (c.user_a, c.user_b) and not public._blocked(c.user_a, c.user_b)
    and exists (select 1 from public.messages m where m.chat_id = c.id and m.sender_id <> auth.uid() and m.removed_at is null
      and m.created_at > case when c.user_a = auth.uid() then greatest(c.cleared_a, c.read_a) else greatest(c.cleared_b, c.read_b) end)
$$;

-- ───────────── Reports and moderation (existing functions, same signatures, extended from progress.sql) ─────────────
alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('lift', 'profile', 'group', 'post', 'comment', 'progress_photo', 'message'));
alter table public.reports drop constraint reports_action_check;
alter table public.reports add constraint reports_action_check check (action is null or action in (
  'dismiss', 'remove_avatar', 'clear_profile_text', 'clear_lift_note', 'clear_group_text',
  'remove_post', 'remove_comment', 'remove_progress_photo', 'remove_message'));

create or replace function public.submit_report(p_target_type text, p_target_id uuid, p_category text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
  v_ok boolean;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_category is null or p_category not in ('spam', 'harassment', 'inappropriate', 'other') then
    raise exception 'invalid_report';
  end if;
  if char_length(coalesce(v_details, '')) > 500 then raise exception 'reason_too_long'; end if;
  v_ok := case p_target_type
    when 'profile' then p_target_id <> v_uid and exists (select 1 from public.profiles where id = p_target_id)
    when 'lift' then exists (
      select 1 from public.lifts l
      where l.id = p_target_id and l.user_id <> v_uid and l.deleted_at is null
        and public._can_view_lift(v_uid, l.id, l.user_id, l.visibility))
    when 'group' then public._member(p_target_id, v_uid)
    -- A post you can see and didn't write.
    when 'post' then exists (
      select 1 from public.posts p
      where p.id = p_target_id and p.author_id <> v_uid and p.removed_at is null
        and public._can_view_post(v_uid, p.author_id, p.audience, p.removed_at))
    -- A live comment by someone else, on a post you can see, not across a block.
    when 'comment' then exists (
      select 1 from public.comments c join public.posts p on p.id = c.post_id
      where c.id = p_target_id and c.deleted_at is null and c.author_id is not null and c.author_id <> v_uid
        and not public._blocked(v_uid, c.author_id)
        and public._can_view_post(v_uid, p.author_id, p.audience, p.removed_at))
    -- Someone else's progress photo that you can see.
    when 'progress_photo' then exists (
      select 1 from public.progress_photos f
      where f.id = p_target_id and f.user_id <> v_uid and public._can_view_progress_photo(v_uid, f.user_id, f.audience))
    -- A message someone sent YOU, still there.
    when 'message' then exists (
      select 1 from public.messages m
      where m.id = p_target_id and m.sender_id <> v_uid and m.removed_at is null and public.can_read_message(m.chat_id, m.created_at))
    else false
  end;
  if not coalesce(v_ok, false) then raise exception 'not_found'; end if;
  if exists (select 1 from public.reports where reporter_id = v_uid and target_type = p_target_type
             and target_id = p_target_id and status = 'open') then
    raise exception 'already_reported';
  end if;
  if (select count(*) from public.reports where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'too_many_reports';
  end if;
  if p_target_type = 'message' then
    update public.messages set reported_body = body where id = p_target_id;
  end if;
  insert into public.reports (reporter_id, target_type, target_id, category, reason)
  values (v_uid, p_target_type, p_target_id, p_category, coalesce(v_details, p_category));
end;
$$;

create or replace function public.mod_reports()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public._is_moderator(auth.uid()) then raise exception 'forbidden'; end if;
  return (
    select coalesce(jsonb_agg(x order by x->>'first_at'), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'target_type', r.target_type,
        'target_id', r.target_id,
        'count', count(*),
        'categories', jsonb_agg(distinct r.category),
        'details', (jsonb_agg(r.reason order by r.created_at desc) filter (where r.reason not in ('spam', 'harassment', 'inappropriate', 'other'))),
        'first_at', min(r.created_at),
        'target', case r.target_type
          when 'profile' then (
            select jsonb_build_object('username', p.username, 'display_name', p.display_name, 'bio', p.bio, 'avatar_path', p.avatar_path)
            from public.profiles p where p.id = r.target_id)
          when 'lift' then (
            select jsonb_build_object('username', p.username, 'exercise', e.name, 'notes', l.notes, 'reps', l.reps,
                                      'entered_weight', l.entered_weight, 'entered_unit', l.entered_unit, 'lift_id', l.id)
            from public.lifts l join public.profiles p on p.id = l.user_id join public.exercises e on e.id = l.exercise_id
            where l.id = r.target_id)
          when 'group' then (
            select jsonb_build_object('name', g.name, 'description', g.description) from public.groups g where g.id = r.target_id)
          when 'post' then (
            select jsonb_build_object('username', a.username, 'body', p.body, 'category', p.feedback_category,
                                      'audience', p.audience, 'created_at', p.created_at, 'removed', p.removed_at is not null)
            from public.posts p join public.profiles a on a.id = p.author_id where p.id = r.target_id)
          when 'comment' then (
            select jsonb_build_object('username', a.username, 'body', c.body, 'post_id', c.post_id,
                                      'created_at', c.created_at, 'deleted', c.deleted_at is not null)
            from public.comments c left join public.profiles a on a.id = c.author_id where c.id = r.target_id)
          when 'progress_photo' then (
            select jsonb_build_object('username', a.username, 'audience', f.audience, 'created_at', f.created_at)
            from public.progress_photos f join public.profiles a on a.id = f.user_id where f.id = r.target_id)
          -- Only the reported message: never the chat around it.
          when 'message' then (
            select jsonb_build_object('username', a.username, 'body', coalesce(m.body, m.reported_body), 'created_at', m.created_at, 'removed', m.removed_at is not null)
            from public.messages m join public.profiles a on a.id = m.sender_id where m.id = r.target_id)
        end
      ) as x
      from public.reports r
      where r.status = 'open'
      group by r.target_type, r.target_id
      order by min(r.created_at)
      limit 100
    ) q
  );
end;
$$;

create or replace function public.mod_resolve_reports(p_target_type text, p_target_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_remove text;
begin
  if not public._is_moderator(v_uid) then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.reports where target_type = p_target_type and target_id = p_target_id and status = 'open') then
    raise exception 'not_found';
  end if;
  if p_action = 'remove_avatar' and p_target_type = 'profile' then
    select avatar_path into v_remove from public.profiles where id = p_target_id;
    update public.profiles set avatar_path = null where id = p_target_id;
  elsif p_action = 'clear_profile_text' and p_target_type = 'profile' then
    update public.profiles set bio = null, display_name = username where id = p_target_id;
  elsif p_action = 'clear_lift_note' and p_target_type = 'lift' then
    update public.lifts set notes = null where id = p_target_id;
  elsif p_action = 'clear_group_text' and p_target_type = 'group' then
    update public.groups set description = null where id = p_target_id;
  elsif p_action = 'remove_post' and p_target_type = 'post' then
    -- The text goes; the row stays (removed) so the report keeps its record. The author sees "removed".
    update public.posts set body = null, removed_at = coalesce(removed_at, now()), removed_by = v_uid where id = p_target_id;
    delete from public.notifications where post_id = p_target_id;
  elsif p_action = 'remove_comment' and p_target_type = 'comment' then
    perform public._remove_comment(p_target_id);
  elsif p_action = 'remove_progress_photo' and p_target_type = 'progress_photo' then
    -- Gone for everyone at once; the app then deletes the files (the daily job is the backstop).
    delete from public.progress_photos where id = p_target_id;
  elsif p_action = 'remove_message' and p_target_type = 'message' then
    update public.messages set body = null, removed_at = coalesce(removed_at, now()) where id = p_target_id;
  elsif p_action <> 'dismiss' then
    raise exception 'invalid_report';
  end if;
  if p_target_type = 'message' then
    update public.messages set reported_body = null where id = p_target_id;
  end if;
  update public.reports
  set status = case when p_action = 'dismiss' then 'dismissed' else 'reviewed' end,
      action = p_action, reviewed_by = v_uid, reviewed_at = now()
  where target_type = p_target_type and target_id = p_target_id and status = 'open';
  return jsonb_build_object('remove_paths', case when v_remove is null then '[]'::jsonb else jsonb_build_array(v_remove) end);
end;
$$;

-- ───────────── Access to functions ─────────────
revoke execute on function
  public._in_chat(uuid, uuid), public.can_read_message(uuid, timestamptz), public.send_message(uuid, uuid, text),
  public.accept_chat(uuid), public.decline_chat(uuid), public.clear_chat(uuid), public.read_chat(uuid), public.unsend_message(uuid),
  public._chat_json(uuid, uuid), public.my_chats(boolean, integer), public.get_chat(uuid, integer, timestamptz), public.unread_chats()
  from public, anon, authenticated;
grant execute on function
  public.can_read_message(uuid, timestamptz), public.send_message(uuid, uuid, text),
  public.accept_chat(uuid), public.decline_chat(uuid), public.clear_chat(uuid), public.read_chat(uuid), public.unsend_message(uuid),
  public.my_chats(boolean, integer), public.get_chat(uuid, integer, timestamptz), public.unread_chats()
  to authenticated;
