-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- SBLift Community — phone and computer notifications for messages (standard Web Push).
--
-- Needs messages.sql.
--   • A row is one browser or Home Screen app where someone turned notifications on. Its address and keys are only
--     ever read by the server; nobody in the app can read them, not even their owner.
--   • An address belongs to one account: turning notifications on after switching accounts moves it.
--   • The server calls claim_message_push once per message. It works out by itself who is told, so nothing a person
--     sends can choose who gets notified. A retried Send notifies once.
--   • A request never carries the stranger's words, only that there is one.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The server posts to this address, so only the real push services are accepted (lib/push/hosts.ts checks again).
  endpoint text not null unique check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[^\s]+$'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}=*$'),
  saved_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id, saved_at desc);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant all on public.push_subscriptions to service_role;

-- When the server took this message to notify about it. Not readable in the app (messages grants list their columns).
alter table public.messages add column notified_at timestamptz;

create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  begin
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (v_uid, p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = v_uid, p256dh = excluded.p256dh, auth = excluded.auth, saved_at = now();
  exception when check_violation or not_null_violation then raise exception 'invalid_request';
  end;
  -- The ten most recent devices.
  delete from public.push_subscriptions where user_id = v_uid and id not in (
    select id from public.push_subscriptions where user_id = v_uid order by saved_at desc, id limit 10);
end;
$$;

-- One device (null: all of yours, when signing out everywhere).
create function public.remove_push_subscription(p_endpoint text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where user_id = auth.uid() and (p_endpoint is null or endpoint = p_endpoint)
$$;

-- Server only. Takes the message (once, ever) and says whom to notify: null when nobody.
create function public.claim_message_push(p_message uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.messages%rowtype;
  v_c public.chats%rowtype;
  v_to uuid;
  v_seen timestamptz;
begin
  update public.messages set notified_at = now() where id = p_message and notified_at is null returning * into v_m;
  if not found or v_m.body is null or v_m.created_at < now() - interval '10 minutes' then return null; end if;
  select * into v_c from public.chats where id = v_m.chat_id;
  if v_c.user_a = v_m.sender_id then
    v_to := v_c.user_b; v_seen := greatest(v_c.read_b, v_c.cleared_b);
  else
    v_to := v_c.user_a; v_seen := greatest(v_c.read_a, v_c.cleared_a);
  end if;
  -- Already read, declined, or blocked either way: nothing to say.
  if v_m.created_at <= v_seen or v_c.status = 'declined' or public._blocked(v_c.user_a, v_c.user_b) then return null; end if;
  return (
    select jsonb_build_object(
      'chat_id', v_c.id, 'username', p.username, 'name', coalesce(nullif(btrim(p.display_name), ''), p.username),
      'body', case when v_c.status = 'accepted' then v_m.body end,
      'devices', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
                  from public.push_subscriptions s where s.user_id = v_to))
    from public.profiles p where p.id = v_m.sender_id);
end;
$$;

revoke execute on function public.save_push_subscription(text, text, text), public.remove_push_subscription(text), public.claim_message_push(uuid)
  from public, anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text), public.remove_push_subscription(text) to authenticated;
grant execute on function public.claim_message_push(uuid) to service_role;
