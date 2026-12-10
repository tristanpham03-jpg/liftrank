import type { Muscle } from "./exercise-muscles";
import { exerciseMuscles } from "./exercise-search";
import { EXERCISE_VOLUME, type VolumeMuscle } from "./exercise-volume";
import type { Exercise } from "./types";

/**
 * Weekly volume: sets per muscle. Each exercise counts toward muscles by its weights in
 * exercise-volume.ts (1 = main mover, ½ = meaningful helper), so 2 sets of leg extensions are 2
 * quad sets and 3 sets of shoulder press are 3 front-delt and 1.5 side-delt sets. A region (Chest,
 * Back, …) counts each set once, at its largest weight there. One side of a left/right set counts
 * half, so a pair is one set. Every muscle keeps where its number came from.
 */
export type Region = "chest" | "back" | "shoulders" | "arms" | "legs" | "core";

export const REGIONS: Region[] = ["chest", "back", "shoulders", "arms", "legs", "core"];
export const REGION_LABEL: Record<Region, string> = { chest: "Chest", back: "Back", shoulders: "Shoulders", arms: "Arms", legs: "Legs", core: "Core" };

export const REGION_MUSCLES: Record<Region, VolumeMuscle[]> = {
  chest: ["chest", "upper_chest"],
  back: ["upper_lats", "lower_lats", "traps", "rear_delts", "erectors"],
  shoulders: ["front_delts", "side_delts"],
  arms: ["biceps", "triceps", "forearms"],
  legs: ["quads", "hamstrings", "glutes", "calves", "adductors", "abductors"],
  core: ["abs", "obliques"],
};

export const MUSCLE_LABEL: Record<VolumeMuscle, string> = {
  chest: "Chest",
  upper_chest: "Upper chest",
  upper_lats: "Upper lats",
  lower_lats: "Lower lats",
  traps: "Traps",
  rear_delts: "Rear delts",
  erectors: "Erectors",
  front_delts: "Front delts",
  side_delts: "Side delts",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  quads: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  calves: "Calves",
  adductors: "Adductors",
  abductors: "Abductors",
  abs: "Abs",
  obliques: "Obliques",
};

const REGION_OF = Object.fromEntries(REGIONS.flatMap((r) => REGION_MUSCLES[r].map((m) => [m, r]))) as Record<VolumeMuscle, Region>;

/** Search tags → volume muscles, for exercises without their own weights (custom ones). */
const FROM_TAG: Partial<Record<Muscle, VolumeMuscle>> = {
  chest: "chest", upper_chest: "upper_chest", front_delts: "front_delts", side_delts: "side_delts", shoulders: "side_delts",
  rear_delts: "rear_delts", triceps: "triceps", biceps: "biceps", forearms: "forearms", lats: "lower_lats", upper_back: "traps",
  traps: "traps", lower_back: "erectors", quads: "quads", hamstrings: "hamstrings", glutes: "glutes", calves: "calves",
  adductors: "adductors", abductors: "abductors", abs: "abs", obliques: "obliques",
};

export type VolumeSet = { exercise_id: string; local_date: string; side?: string | null };
type Muscled = Pick<Exercise, "name" | "aliases"> & Partial<Pick<Exercise, "slug" | "category" | "muscle_group" | "primary_muscles" | "secondary_muscles">>;

/** One exercise's share of a muscle's number: its sets that week × the weight. */
export type Contribution = { exerciseId: string; name: string; sets: number; weight: number; total: number };
export type MuscleVolume = { muscle: VolumeMuscle; sets: number; from: Contribution[] };
export type RegionVolume = { region: Region; sets: number; muscles: MuscleVolume[] };
export type WeekVolume = { start: string; total: number; regions: RegionVolume[] };

const DAY = 864e5;
const noon = (d: string) => Date.parse(`${d}T12:00:00Z`);
const shift = (d: string, days: number) => new Date(noon(d) + days * DAY).toISOString().slice(0, 10);

/** The Monday of the week a date (YYYY-MM-DD) falls in. */
export function weekStart(day: string): string {
  const dow = new Date(noon(day)).getUTCDay(); // 0 = Sunday
  return shift(day, -((dow + 6) % 7));
}

/** What one set of an exercise counts for, muscle by muscle. */
export function volumeWeights(ex: Muscled): Partial<Record<VolumeMuscle, number>> {
  const own = ex.slug ? EXERCISE_VOLUME[ex.slug] : undefined;
  if (own) return own;
  const out: Partial<Record<VolumeMuscle, number>> = {};
  for (const m of exerciseMuscles(ex).primary) {
    const v = FROM_TAG[m];
    if (v) out[v] = 1;
  }
  return out;
}

/** Volume for the week starting `start` (a Monday), from sets of any dates. `days` < 7 counts only that many days from Monday (to compare a week so far like for like). */
export function weekVolume(sets: VolumeSet[], exercises: Map<string, Muscled>, start: string, days = 7): WeekVolume {
  const end = shift(start, days);
  // Sets per exercise this week (a left/right side is half a set).
  const perExercise = new Map<string, number>();
  let total = 0;
  for (const s of sets) {
    if (s.local_date < start || s.local_date >= end || !exercises.has(s.exercise_id)) continue;
    const share = s.side === "left" || s.side === "right" ? 0.5 : 1;
    perExercise.set(s.exercise_id, (perExercise.get(s.exercise_id) ?? 0) + share);
    total += share;
  }
  const muscle = new Map<VolumeMuscle, Contribution[]>();
  const region = new Map<Region, number>();
  for (const [id, n] of perExercise) {
    const ex = exercises.get(id)!;
    const w = volumeWeights(ex);
    const best = new Map<Region, number>();
    for (const [m, weight] of Object.entries(w) as [VolumeMuscle, number][]) {
      if (!weight) continue;
      const list = muscle.get(m) ?? [];
      list.push({ exerciseId: id, name: ex.name, sets: n, weight, total: n * weight });
      muscle.set(m, list);
      best.set(REGION_OF[m], Math.max(best.get(REGION_OF[m]) ?? 0, weight));
    }
    for (const [r, x] of best) region.set(r, (region.get(r) ?? 0) + n * x);
  }
  return {
    start,
    total,
    regions: REGIONS.map((r) => ({
      region: r,
      sets: region.get(r) ?? 0,
      muscles: REGION_MUSCLES[r].map((m) => {
        const from = (muscle.get(m) ?? []).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
        return { muscle: m, sets: from.reduce((x, c) => x + c.total, 0), from };
      }),
    })),
  };
}

/** This week and the `count - 1` weeks before it, oldest first. */
export function recentWeeks(sets: VolumeSet[], exercises: Map<string, Muscled>, today: string, count: number): WeekVolume[] {
  const thisWeek = weekStart(today);
  return Array.from({ length: count }, (_, i) => weekVolume(sets, exercises, shift(thisWeek, -7 * (count - 1 - i))));
}

/** Last week up to the same weekday as `today` (Monday = 1 day), so "this week so far" compares like for like. */
export function lastWeekSoFar(sets: VolumeSet[], exercises: Map<string, Muscled>, today: string): WeekVolume {
  const start = weekStart(today);
  const days = Math.round((noon(today) - noon(start)) / DAY) + 1;
  return weekVolume(sets, exercises, shift(start, -7), days);
}

/** "12", "7.5": sets to one decimal, only when needed. */
export const formatSets = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
