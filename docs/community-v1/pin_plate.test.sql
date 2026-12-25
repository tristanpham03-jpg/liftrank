-- Test for pin_plate.sql. ALWAYS rolled back; run only through scripts/staging-sql-test.mjs.
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000c4f01';
  r jsonb; n int;
begin
  select count(*) into n from public.exercises where is_active; if n <> 114 then raise exception 'P1: % exercises', n; end if;
  select count(*) into n from public.exercises where slug ~ '^(pin|plate)-loaded-'; if n <> 23 then raise exception 'P1: % new', n; end if;
  -- The number logged matches how the machine is loaded, for every machine, old and new.
  if exists (select 1 from public.exercises where (equipment_type = 'plate_loaded') <> (weight_convention = 'plates_total')
             or (equipment_type = 'selectorized' and weight_convention <> 'stack')
             or (slug like 'pin-loaded-%' and equipment_type <> 'selectorized') or (slug like 'plate-loaded-%' and equipment_type <> 'plate_loaded')) then
    raise exception 'P2: loading'; end if;
  if exists (select 1 from public.exercises where slug ~ '^(pin|plate)-loaded-' and (cardinality(primary_muscles) = 0 or not supports_machine_selection or flag_threshold_kg >= max_weight_kg)) then
    raise exception 'P2: details'; end if;
  if exists (select 1 from public.exercise_aliases group by alias having count(*) > 1) then raise exception 'P3: shared search word'; end if;
  select count(distinct e.id) into n from public.exercises e join public.exercise_aliases x on x.exercise_id = e.id where e.slug ~ '^(pin|plate)-loaded-';
  if n <> 23 then raise exception 'P3: search words on %', n; end if;

  -- A lift on one version stays off the other's board.
  insert into auth.users (id, email) values (a, 'pinplate@example.com');
  update public.profiles set username = 'pinplate_01' where id = a;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.submit_lift((select id from public.exercises where slug = 'pin-loaded-leg-press'), 400, 'lb', 8, null, 'public', '{}', null, gen_random_uuid());
  if not (r ->> 'is_ranked')::boolean then raise exception 'P4: not ranked'; end if;
  execute 'reset role';
  if (select count(*) from public.lifts l join public.exercises e on e.id = l.exercise_id where l.user_id = a and e.slug = 'pin-loaded-leg-press' and l.weight_convention = 'stack') <> 1
     or exists (select 1 from public.lifts l join public.exercises e on e.id = l.exercise_id where l.user_id = a and e.slug = 'leg-press') then raise exception 'P4: wrong board'; end if;
  raise notice 'pin_plate: all passed';
end $$;
