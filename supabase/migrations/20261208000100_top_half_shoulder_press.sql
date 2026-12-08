-- SBLift 0025: Top-Half Shoulder Press (a partial-range press for the front delts).
-- Catalog data only: one exercise, its search aliases, left/right logging off.

insert into public.exercises
  (name, slug, category, muscle_group, equipment_type, ranking_method, weight_convention,
   supports_machine_selection, max_weight_kg, flag_threshold_kg, popular_rank, primary_muscles, secondary_muscles)
values
  ('Top-Half Shoulder Press', 'top-half-shoulder-press', 'shoulders', 'Front delts', 'smith_machine', 'e1rm', 'total', true, 250, 140, 88,
    array['Front shoulders (anterior deltoids)'], array['Triceps'])
on conflict (slug) do nothing;

insert into public.exercise_aliases (exercise_id, alias)
select e.id, a.alias
from (values
  ('top-half-shoulder-press', 'top half shoulder press'), ('top-half-shoulder-press', 'top half press'),
  ('top-half-shoulder-press', 'partial shoulder press'), ('top-half-shoulder-press', 'top half ohp'),
  ('top-half-shoulder-press', 'half rep shoulder press')
) as a(slug, alias)
join public.exercises e on e.slug = a.slug
on conflict do nothing;
