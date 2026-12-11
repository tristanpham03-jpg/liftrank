-- SBLift 0026: Bicep Supination becomes a cable exercise; three new cable exercises.
-- Catalog data only. No lifts, sets or scores change.
--
-- 1. Bicep Supination: dumbbell → cable (stack weight, machine selection on). Still training-only
--    (ranking 'none'). Dumbbell search words are replaced with cable ones. Sets already logged keep
--    their numbers; they were entered per dumbbell, new ones are the stack number.
-- 2. TNF Reverse Curl: wrists in cuff straps on a cable, reverse curl while holding an unattached bar
--    as a grip cue. Named as the SBL community calls it (credit to TNF, its creator).
-- 3. Cuffed Cable Lateral Raise: cuff on the wrist instead of a handle; its own exercise because the
--    loading differs from a handle lateral raise.
-- 4. Standing Cable Crunch: its own exercise; the kneeling one stays "Cable Crunch".

update public.exercises
   set equipment_type = 'cable', weight_convention = 'stack', supports_machine_selection = true
 where slug = 'bicep-supination';

delete from public.exercise_aliases x
 using public.exercises e
 where e.id = x.exercise_id and e.slug = 'bicep-supination' and x.alias in ('dumbbell supination', 'db supination');

insert into public.exercises
  (name, slug, category, muscle_group, equipment_type, ranking_method, weight_convention,
   supports_machine_selection, max_weight_kg, flag_threshold_kg, popular_rank, primary_muscles, secondary_muscles)
values
  ('TNF Reverse Curl', 'tnf-reverse-curl', 'arms', 'Forearms', 'cable', 'e1rm', 'stack', true, 100, 50, 89,
    array['Forearms (brachioradialis)'], array['Brachialis']),
  ('Cuffed Cable Lateral Raise', 'cuffed-cable-lateral-raise', 'shoulders', 'Side delts', 'cable', 'e1rm', 'stack', true, 80, 40, 90,
    array['Side shoulders (lateral deltoids)'], array['Traps']),
  ('Standing Cable Crunch', 'standing-cable-crunch', 'core', 'Abs', 'cable', 'e1rm', 'stack', true, 200, 110, 91,
    array['Abs (rectus abdominis)'], array['Obliques'])
on conflict (slug) do nothing;

update public.exercises set supports_unilateral = true where slug = 'cuffed-cable-lateral-raise';

insert into public.exercise_aliases (exercise_id, alias)
select e.id, a.alias
from (values
  ('bicep-supination', 'cable supination'), ('bicep-supination', 'cable bicep supination'),
  ('bicep-supination', 'cable supinations'),
  ('tnf-reverse-curl', 'tnf'), ('tnf-reverse-curl', 'tnf curl'), ('tnf-reverse-curl', 'tnf reverse curls'),
  ('tnf-reverse-curl', 'cuffed reverse curl'), ('tnf-reverse-curl', 'strap reverse curl'),
  ('tnf-reverse-curl', 'vulken reverse curl'),
  ('cuffed-cable-lateral-raise', 'cuffed lateral raise'), ('cuffed-cable-lateral-raise', 'cuffed lateral'),
  ('cuffed-cable-lateral-raise', 'cuffed lat raise'), ('cuffed-cable-lateral-raise', 'cuff lateral raise'),
  ('cuffed-cable-lateral-raise', 'cuffed cable lateral'),
  ('standing-cable-crunch', 'standing crunch'), ('standing-cable-crunch', 'standing cable crunches'),
  ('standing-cable-crunch', 'standing rope crunch')
) as a(slug, alias)
join public.exercises e on e.slug = a.slug
on conflict do nothing;
