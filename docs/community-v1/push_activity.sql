-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- SBLift Community — phone and computer notifications for friend requests, comments and follows.
--
-- Needs push.sql.
--   • Only repeats what is already under the bell: whether to tell someone was decided when that row was written
--     (their settings, blocks), and _visible_notifications decides it again here.
--   • The server calls claim_activity_push after someone does one of these things. Each is sent once, ever.
--   • The log outlives the notification, so request, cancel, request again (or comment, delete, comment) can't keep
--     buzzing somebody's phone.
--   • Never returns what a comment says: anyone can comment on a Community post.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════

create table public.push_log (
  notification_id uuid primary key, -- no reference: the row must stay when the notification goes
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  sent boolean not null, -- false: held back by a limit below
  at timestamptz not null default now()
);
create index push_log_pair_idx on public.push_log (actor_id, recipient_id, at desc);
create index push_log_recipient_idx on public.push_log (recipient_id);
create index push_log_at_idx on public.push_log (at);
alter table public.push_log enable row level security;
revoke all on public.push_log from anon, authenticated;
grant all on public.push_log to service_role;

create index notifications_actor_idx on public.notifications (actor_id, created_at desc);

-- Server only. What this person just did that somebody should hear about, with that somebody's devices.
create function public.claim_activity_push(p_actor uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n record;
  v_send boolean;
  v_out jsonb := '[]'::jsonb;
begin
  -- One at a time per person, so two quick actions can't both slip under a limit or send the same thing.
  perform pg_advisory_xact_lock(hashtextextended('activity_push:' || p_actor::text, 0));
  delete from public.push_log where at < now() - interval '2 days';
  for n in
    select x.id, x.recipient_id, x.type, x.post_id from public.notifications x
    where x.actor_id = p_actor and x.created_at > now() - interval '10 minutes' and x.read_at is null
      and x.type in ('friend_request', 'friend_accepted', 'new_follower', 'post_comment', 'comment_reply')
      and not exists (select 1 from public.push_log l where l.notification_id = x.id)
      and exists (select 1 from public._visible_notifications(x.recipient_id) v where v.id = x.id)
      -- Unfollowing or unfriending leaves the notification behind.
      and (x.type <> 'new_follower' or public._follows(p_actor, x.recipient_id))
      and (x.type <> 'friend_accepted' or public._friends(p_actor, x.recipient_id))
    order by x.created_at, x.id
  loop
    if n.type in ('post_comment', 'comment_reply') then
      -- Six an hour from one person to another; the rest wait under the bell.
      v_send := (select count(*) from public.push_log l where l.actor_id = p_actor and l.recipient_id = n.recipient_id and l.sent
                 and l.type in ('post_comment', 'comment_reply') and l.at > now() - interval '1 hour') < 6;
    else
      v_send := not exists (select 1 from public.push_log l where l.actor_id = p_actor and l.recipient_id = n.recipient_id and l.sent
                 and l.type = n.type and l.at > now() - interval '24 hours');
    end if;
    insert into public.push_log (notification_id, recipient_id, actor_id, type, sent) values (n.id, n.recipient_id, p_actor, n.type, v_send);
    if v_send then
      v_out := v_out || (
        select jsonb_build_object(
          'id', n.id, 'type', n.type, 'post_id', n.post_id, 'username', p.username,
          'name', coalesce(nullif(btrim(p.display_name), ''), p.username),
          'devices', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
                      from public.push_subscriptions s where s.user_id = n.recipient_id))
        from public.profiles p where p.id = p_actor);
    end if;
  end loop;
  return v_out;
end;
$$;

revoke execute on function public.claim_activity_push(uuid) from public, anon, authenticated;
grant execute on function public.claim_activity_push(uuid) to service_role;
