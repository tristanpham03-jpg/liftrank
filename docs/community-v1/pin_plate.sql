-- Pin-loaded and plate-loaded versions of every machine: 23 exercises, 91 → 114.
-- Catalog data only. Existing exercises, lifts, sets and scores don't change.
--
-- Each is its own exercise because the logged number means something else (the number on the stack, or all the
-- plates on both sides), so it needs its own history, records and board. The pairs are in src/lib/exercise-loading.ts.

insert into public.exercises
  (name, slug, category, muscle_group, equipment_type, ranking_method, weight_convention,
   supports_machine_selection, max_weight_kg, flag_threshold_kg, popular_rank, primary_muscles, secondary_muscles)
values
  ('Plate-Loaded Chest Press', 'plate-loaded-chest-press', 'chest', 'Chest', 'plate_loaded', 'e1rm', 'plates_total', true, 600, 300, 92,
    array['Chest (pectoralis major)'], array['Triceps', 'Front shoulders (anterior deltoids)']),
  ('Plate-Loaded Shoulder Press', 'plate-loaded-shoulder-press', 'shoulders', 'Shoulders', 'plate_loaded', 'e1rm', 'plates_total', true, 500, 250, 93,
    array['Front shoulders (anterior deltoids)', 'Side shoulders (lateral deltoids)'], array['Triceps']),
  ('Plate-Loaded Pec Deck', 'plate-loaded-pec-deck', 'chest', 'Chest', 'plate_loaded', 'e1rm', 'plates_total', true, 300, 180, 94,
    array['Chest (pectoralis major)'], array['Front shoulders (anterior deltoids)']),
  ('Plate-Loaded Rear Delt Fly', 'plate-loaded-rear-delt-fly', 'shoulders', 'Rear delts', 'plate_loaded', 'e1rm', 'plates_total', true, 250, 130, 95,
    array['Rear shoulders (posterior deltoids)'], array['Upper back (rhomboids, middle traps)']),
  ('Plate-Loaded Lateral Raise', 'plate-loaded-lateral-raise', 'shoulders', 'Side delts', 'plate_loaded', 'e1rm', 'plates_total', true, 150, 80, 96,
    array['Side shoulders (lateral deltoids)'], array['Traps']),
  ('Plate-Loaded Lat Pulldown', 'plate-loaded-lat-pulldown', 'back', 'Lats', 'plate_loaded', 'e1rm', 'plates_total', true, 500, 250, 97,
    array['Lats (latissimus dorsi)'], array['Upper back (rhomboids, middle traps)', 'Biceps', 'Rear shoulders (posterior deltoids)']),
  ('Plate-Loaded Preacher Curl', 'plate-loaded-preacher-curl', 'arms', 'Biceps', 'plate_loaded', 'e1rm', 'plates_total', true, 250, 120, 98,
    array['Biceps'], array['Forearms']),
  ('Plate-Loaded Leg Extension', 'plate-loaded-leg-extension', 'legs', 'Quads', 'plate_loaded', 'e1rm', 'plates_total', true, 400, 220, 99,
    array['Quads'], array[]::text[]),
  ('Plate-Loaded Seated Leg Curl', 'plate-loaded-seated-leg-curl', 'legs', 'Hamstrings', 'plate_loaded', 'e1rm', 'plates_total', true, 350, 180, 100,
    array['Hamstrings'], array['Calves']),
  ('Plate-Loaded Lying Leg Curl', 'plate-loaded-lying-leg-curl', 'legs', 'Hamstrings', 'plate_loaded', 'e1rm', 'plates_total', true, 300, 150, 101,
    array['Hamstrings'], array['Calves']),
  ('Plate-Loaded Calf Raise', 'plate-loaded-calf-raise', 'legs', 'Calves', 'plate_loaded', 'e1rm', 'plates_total', true, 700, 350, 102,
    array['Calves'], array[]::text[]),
  ('Plate-Loaded Hip Abduction', 'plate-loaded-hip-abduction', 'legs', 'Outer hips (abductors)', 'plate_loaded', 'e1rm', 'plates_total', true, 400, 200, 103,
    array['Hip abductors (gluteus medius)'], array['Glutes']),
  ('Plate-Loaded Hip Adduction', 'plate-loaded-hip-adduction', 'legs', 'Inner thighs (adductors)', 'plate_loaded', 'e1rm', 'plates_total', true, 400, 200, 104,
    array['Inner thighs (adductors)'], array[]::text[]),
  ('Plate-Loaded Ab Crunch', 'plate-loaded-ab-crunch', 'core', 'Abs', 'plate_loaded', 'e1rm', 'plates_total', true, 250, 130, 105,
    array['Abs (rectus abdominis)'], array['Obliques']),
  ('Pin-Loaded Leg Press', 'pin-loaded-leg-press', 'legs', 'Quads & glutes', 'selectorized', 'e1rm', 'stack', true, 700, 400, 106,
    array['Quads', 'Glutes'], array['Hamstrings', 'Inner thighs (adductors)']),
  ('Pin-Loaded Hack Squat', 'pin-loaded-hack-squat', 'legs', 'Quads', 'selectorized', 'e1rm', 'stack', true, 500, 300, 107,
    array['Quads'], array['Glutes']),
  ('Pin-Loaded Incline Chest Press', 'pin-loaded-incline-chest-press', 'chest', 'Upper chest', 'selectorized', 'e1rm', 'stack', true, 450, 250, 108,
    array['Upper chest (clavicular pectoralis)'], array['Triceps', 'Front shoulders (anterior deltoids)']),
  ('Pin-Loaded Row', 'pin-loaded-row', 'back', 'Back', 'selectorized', 'e1rm', 'stack', true, 400, 230, 109,
    array['Upper back (rhomboids, middle traps)', 'Lats (latissimus dorsi)'], array['Biceps', 'Rear shoulders (posterior deltoids)']),
  ('Pin-Loaded T-Bar Row', 'pin-loaded-t-bar-row', 'back', 'Back', 'selectorized', 'e1rm', 'stack', true, 400, 230, 110,
    array['Upper back (rhomboids, middle traps)', 'Lats (latissimus dorsi)'], array['Biceps', 'Rear shoulders (posterior deltoids)', 'Lower back (spinal erectors)']),
  ('Pin-Loaded Chest-Supported Row', 'pin-loaded-chest-supported-row', 'back', 'Back', 'selectorized', 'e1rm', 'stack', true, 400, 230, 111,
    array['Upper back (rhomboids, middle traps)', 'Lats (latissimus dorsi)'], array['Biceps', 'Rear shoulders (posterior deltoids)']),
  ('Pin-Loaded Chest-Supported Wide-Grip Row', 'pin-loaded-chest-supported-wide-grip-row', 'back', 'Upper back', 'selectorized', 'e1rm', 'stack', true, 350, 200, 112,
    array['Upper back (rhomboids, middle traps)', 'Rear shoulders (posterior deltoids)'], array['Lats (latissimus dorsi)', 'Biceps']),
  ('Pin-Loaded Chest-Supported Close-Grip Row', 'pin-loaded-chest-supported-close-grip-row', 'back', 'Back', 'selectorized', 'e1rm', 'stack', true, 350, 200, 113,
    array['Lats (latissimus dorsi)', 'Upper back (rhomboids, middle traps)'], array['Biceps', 'Rear shoulders (posterior deltoids)']),
  ('Pin-Loaded Close-Grip Lat Row', 'pin-loaded-close-grip-lat-row', 'back', 'Lats', 'selectorized', 'e1rm', 'stack', true, 350, 200, 114,
    array['Lats (latissimus dorsi)'], array['Upper back (rhomboids, middle traps)', 'Biceps'])
on conflict (slug) do nothing;

update public.exercises set supports_unilateral = true where slug in (
  'plate-loaded-chest-press', 'plate-loaded-shoulder-press', 'plate-loaded-rear-delt-fly', 'plate-loaded-lateral-raise', 'plate-loaded-lat-pulldown', 'plate-loaded-preacher-curl', 'plate-loaded-leg-extension', 'plate-loaded-seated-leg-curl', 'plate-loaded-lying-leg-curl', 'plate-loaded-calf-raise', 'pin-loaded-leg-press', 'pin-loaded-incline-chest-press', 'pin-loaded-row', 'pin-loaded-chest-supported-row', 'pin-loaded-chest-supported-wide-grip-row', 'pin-loaded-chest-supported-close-grip-row', 'pin-loaded-close-grip-lat-row');

insert into public.exercise_aliases (exercise_id, alias)
select e.id, a.alias
from (values
  ('plate-loaded-chest-press', 'hammer strength chest press'), ('plate-loaded-chest-press', 'iso lateral chest press'), ('plate-loaded-chest-press', 'plate loaded bench press'),
  ('plate-loaded-shoulder-press', 'hammer strength shoulder press'), ('plate-loaded-shoulder-press', 'iso lateral shoulder press'), ('plate-loaded-shoulder-press', 'plate loaded ohp'),
  ('plate-loaded-pec-deck', 'plate loaded fly'), ('plate-loaded-pec-deck', 'plate loaded chest fly'),
  ('plate-loaded-rear-delt-fly', 'plate loaded reverse fly'), ('plate-loaded-rear-delt-fly', 'plate loaded reverse pec deck'),
  ('plate-loaded-lateral-raise', 'plate loaded side raise'),
  ('plate-loaded-lat-pulldown', 'hammer strength pulldown'), ('plate-loaded-lat-pulldown', 'iso lateral pulldown'), ('plate-loaded-lat-pulldown', 'plate loaded pull down'),
  ('plate-loaded-preacher-curl', 'plate loaded bicep curl'),
  ('plate-loaded-leg-extension', 'plate loaded quad extension'),
  ('plate-loaded-seated-leg-curl', 'plate loaded hamstring curl'),
  ('plate-loaded-lying-leg-curl', 'plate loaded prone leg curl'),
  ('plate-loaded-calf-raise', 'plate loaded calves'),
  ('plate-loaded-hip-abduction', 'plate loaded abductor'),
  ('plate-loaded-hip-adduction', 'plate loaded adductor'),
  ('plate-loaded-ab-crunch', 'plate loaded crunch'),
  ('pin-loaded-leg-press', 'seated leg press'), ('pin-loaded-leg-press', 'horizontal leg press'), ('pin-loaded-leg-press', 'stack leg press'),
  ('pin-loaded-hack-squat', 'stack hack squat'),
  ('pin-loaded-incline-chest-press', 'stack incline press'), ('pin-loaded-incline-chest-press', 'pin loaded incline press'),
  ('pin-loaded-row', 'pin loaded machine row'), ('pin-loaded-row', 'seated row machine'), ('pin-loaded-row', 'stack row'),
  ('pin-loaded-t-bar-row', 'pin loaded tbar row'),
  ('pin-loaded-chest-supported-row', 'pin loaded csr'), ('pin-loaded-chest-supported-row', 'stack chest supported row'),
  ('pin-loaded-chest-supported-wide-grip-row', 'pin loaded wide grip row'),
  ('pin-loaded-chest-supported-close-grip-row', 'pin loaded close grip row'),
  ('pin-loaded-close-grip-lat-row', 'pin loaded lat row')
) as a(slug, alias)
join public.exercises e on e.slug = a.slug
on conflict do nothing;
