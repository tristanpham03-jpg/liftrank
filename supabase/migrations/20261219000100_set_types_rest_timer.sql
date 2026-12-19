-- LiftRank 0028 — set types and an optional rest timer.
--
-- • training_sets.set_type: normal (default), warmup, drop, failure. Drop and failure sets are labels: they count
--   like any set. A warm-up never counts: it is never ranked (so no personal best, PR suggestion or "best" uses it),
--   and it can't be put on a leaderboard. One trigger enforces "never ranked" on every write path, including
--   update_training_set, which recomputes is_ranked from the weight and reps.
-- • finish_training_session reads an optional "type" per set (absent = normal, so drafts saved before this keep
--   working). Same signature: its grant stays.
-- • submit_training_set refuses warm-ups. Same signature: its grant stays.
-- • user_settings.rest_timer_seconds: null = off (the default); 15–600 = count down that long after each set.
--
-- Additive only: one column with a default, one nullable column, one trigger, two replaced function bodies.

alter table public.training_sets add column set_type text not null default 'normal'
  check (set_type in ('normal', 'warmup', 'drop', 'failure'));

create function public._training_set_type_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.set_type = 'warmup' then
    new.is_ranked := false;
  end if;
  return new;
end;
$$;

create trigger training_sets_type_rules
  before insert or update on public.training_sets
  for each row execute function public._training_set_type_rules();

revoke execute on function public._training_set_type_rules() from public, anon, authenticated;

create or replace function public.finish_training_session(p_session_id uuid, p_finish_key uuid, p_local_date date, p_sets jsonb,
  p_notes text, p_exercise_notes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_s public.training_sessions%rowtype;
  v_item jsonb;
  v_vals record;
  v_ex uuid;
  v_side text;
  v_weight numeric;
  v_unit public.weight_unit;
  v_reps integer;
  v_rir smallint;
  v_type text;
  v_num integer;
  v_counts jsonb := '{}'::jsonb;
  v_slot text;
  v_set_id uuid;
  v_ended timestamptz := now();
  v_bests jsonb := '{}'::jsonb;  -- exercise_id -> {best, prior}, taken before this session's sets are inserted
  v_b jsonb;
  v_rec record;
  v_prs jsonb := '[]'::jsonb;
  v_result jsonb;
  v_n integer := 0;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_finish_key is null then raise exception 'invalid_request'; end if;
  select * into v_s from public.training_sessions where id = p_session_id and user_id = v_uid for update;
  if not found then raise exception 'not_found'; end if;
  if v_s.status = 'completed' then
    if v_s.finish_key = p_finish_key then return v_s.result || jsonb_build_object('already', true); end if;
    raise exception 'session_already_ended';
  end if;
  if v_s.status <> 'active' then raise exception 'session_not_active'; end if;
  perform public._check_training_date(p_local_date, v_ended);
  if p_sets is null or jsonb_typeof(p_sets) <> 'array' or jsonb_array_length(p_sets) > 300 then raise exception 'invalid_request'; end if;
  if v_notes is not null and char_length(v_notes) > 1000 then raise exception 'notes_too_long'; end if;
  if p_exercise_notes is not null and (jsonb_typeof(p_exercise_notes) <> 'object' or pg_column_size(p_exercise_notes) >= 65536) then
    raise exception 'invalid_request';
  end if;

  for v_item in select * from jsonb_array_elements(p_sets) loop
    v_ex := (v_item ->> 'exercise_id')::uuid;
    v_side := nullif(v_item ->> 'side', '');
    v_weight := (v_item ->> 'weight')::numeric;
    v_unit := nullif(v_item ->> 'unit', '')::public.weight_unit;
    v_reps := (v_item ->> 'reps')::integer;
    v_rir := (v_item ->> 'rir')::smallint;
    if v_rir is not null and (v_rir < 0 or v_rir > 10) then raise exception 'invalid_rir'; end if;
    -- 0028: warm-up / drop set / to failure; absent means a normal set (drafts from before this change).
    v_type := coalesce(nullif(v_item ->> 'type', ''), 'normal');
    if v_type not in ('normal', 'warmup', 'drop', 'failure') then raise exception 'invalid_request'; end if;
    select * into v_vals from public._training_values(v_ex, v_weight, v_unit, v_reps);
    perform public._check_side(v_ex, v_side);
    if not v_bests ? v_ex::text then
      v_bests := v_bests || jsonb_build_object(v_ex::text, jsonb_build_object(
        'best', public._personal_best(v_uid, v_ex, null),
        'prior', exists (select 1 from public.training_sets where user_id = v_uid and exercise_id = v_ex and is_ranked and side is null and local_date < p_local_date)
              or exists (select 1 from public.lifts where user_id = v_uid and exercise_id = v_ex and is_ranked and deleted_at is null and invalidated_at is null)));
    end if;
    -- Set numbers count per exercise and side, in the order given.
    v_slot := v_ex::text || ':' || coalesce(v_side, '');
    v_num := coalesce((v_counts ->> v_slot)::integer, 0) + 1;
    if v_num > 30 then raise exception 'invalid_set_number'; end if;
    v_counts := v_counts || jsonb_build_object(v_slot, v_num);
    insert into public.training_sets (user_id, exercise_id, day_id, session_id, set_number, side, entered_weight, entered_unit,
      weight_kg, reps, rir, score, is_ranked, local_date, performed_at, client_key, set_type)
    values (v_uid, v_ex, v_s.day_id, v_s.id, v_num, v_side, v_weight, case when v_weight is null then null else v_unit end,
      v_vals.weight_kg, v_reps, v_rir, v_vals.score, v_vals.is_ranked, p_local_date, v_ended, gen_random_uuid(), v_type)
    returning id into v_set_id;
    -- 0020: a recording attached to this draft row (same session and exercise) now belongs to the saved set.
    if nullif(v_item ->> 'ref', '') is not null then
      update public.personal_recordings set training_set_id = v_set_id, draft_ref = null
      where user_id = v_uid and session_id = v_s.id and draft_ref = v_item ->> 'ref' and exercise_id = v_ex and training_set_id is null;
    end if;
    v_n := v_n + 1;
  end loop;

  -- One PR suggestion per exercise: this session's best both-sides set, if it beats every earlier one.
  for v_rec in
    select distinct on (t.exercise_id) t.id, t.exercise_id, t.score
    from public.training_sets t
    where t.session_id = v_s.id and t.side is null and t.is_ranked
    order by t.exercise_id, t.score desc, t.set_number
  loop
    v_b := v_bests -> v_rec.exercise_id::text;
    if (v_b ->> 'prior')::boolean and v_b ->> 'best' is not null and v_rec.score > (v_b ->> 'best')::numeric then
      v_prs := v_prs || jsonb_build_object('set_id', v_rec.id, 'exercise_id', v_rec.exercise_id);
    end if;
  end loop;

  v_result := jsonb_build_object('session_id', v_s.id, 'sets', v_n, 'prs', v_prs);
  update public.training_sessions set
    status = 'completed', ended_at = v_ended, local_date = p_local_date, finish_key = p_finish_key,
    result = v_result, notes = v_notes, exercise_notes = coalesce(p_exercise_notes, '{}'::jsonb),
    draft = '{}'::jsonb, updated_at = now()
  where id = v_s.id;
  return v_result || jsonb_build_object('already', false);
end;
$$;

create or replace function public.submit_training_set(p_set_id uuid, p_visibility public.lift_visibility, p_group_ids uuid[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_set public.training_sets%rowtype;
  v_res jsonb;
  v_lift uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_set from public.training_sets where id = p_set_id and user_id = v_uid for update;
  if not found then raise exception 'not_found'; end if;
  if v_set.side is not null then raise exception 'unilateral_not_on_boards'; end if;
  -- 0028: a warm-up is never a leaderboard lift.
  if v_set.set_type = 'warmup' then raise exception 'warmup_not_on_boards'; end if;
  if exists (select 1 from public.lifts where training_set_id = p_set_id and deleted_at is null) then
    raise exception 'already_submitted';
  end if;
  v_res := public.submit_lift(
    v_set.exercise_id, v_set.entered_weight, v_set.entered_unit, v_set.reps, v_set.performed_at,
    p_visibility, coalesce(p_group_ids, '{}'), null, gen_random_uuid(),
    v_set.machine_manufacturer_id, v_set.machine_model_id
  );
  v_lift := (v_res ->> 'lift_id')::uuid;
  if exists (select 1 from public.lifts where id = v_lift and training_set_id is not null and training_set_id <> p_set_id) then
    raise exception 'already_submitted';
  end if;
  update public.lifts set training_set_id = p_set_id where id = v_lift;
  update public.training_sets set pr_dismissed = true where id = p_set_id;
  return v_res;
end;
$$;

alter table public.user_settings add column rest_timer_seconds smallint
  check (rest_timer_seconds is null or rest_timer_seconds between 15 and 600);
grant update (rest_timer_seconds) on public.user_settings to authenticated;
