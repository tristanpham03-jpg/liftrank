import type { Muscle } from "./exercise-muscles";
import { exerciseMuscles } from "./exercise-search";
import type { Exercise } from "./types";

/**
 * Weekly volume: sets per muscle, counting only exercises that train the
 * muscle directly (its main muscles). Two sets of leg extensions are two sets
 * of quads; bench press adds chest sets, not triceps. A region (Chest, Back, …)
 * counts a set once even when several of its muscles are main muscles (an
 * incline press is one chest set). One side of a left/right set counts half,
 * so a pair is one set.
 */
export type Region = "chest" | "back" | "shoulders" | "arms" | "legs" | "core";

export const REGIONS: Region[] = ["chest", "back", "shoulders", "arms", "legs", "core"];
export const REGION_LABEL: Record<Region, string> = { chest: "Chest", back: "Back", shoulders: "Shoulders", arms: "Arms", legs: "Legs", core: "Core" };

/** Muscles shown under each region, in display order. ("shoulders" is a general tag folded into the delts.) */
export const REGION_MUSCLES: Record<Region, Muscle[]> = {
  chest: ["chest", "upper_chest"],
  back: ["lats", "upper_back", "traps", "lower_back"],
  shoulders: ["front_delts", "side_delts", "rear_delts"],
  arms: ["biceps", "triceps", "forearms"],
  legs: ["quads", "hamstrings", "glutes", "calves", "adductors", "abductors"],
  core: ["abs", "obliques", "hip_flexors"],
};

export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: "Chest",
  upper_chest: "Upper chest",
  front_delts: "Front delts",
  side_delts: "Side delts",
  rear_delts: "Rear delts",
  shoulders: "Delts",
  triceps: "Triceps",
  biceps: "Biceps",
  forearms: "Forearms",
  lats: "Lats",
  upper_back: "Upper back",
  traps: "Traps",
  lower_back: "Lower back",
  quads: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  calves: "Calves",
  adductors: "Adductors",
  abductors: "Abductors",
  abs: "Abs",
  obliques: "Obliques",
  hip_flexors: "Hip flexors",
};

const REGION_OF = Object.fromEntries(REGIONS.flatMap((r) => REGION_MUSCLES[r].map((m) => [m, r]))) as Record<Muscle, Region>;
REGION_OF.shoulders = "shoulders";

export type VolumeSet = { exercise_id: string; local_date: string; side?: string | null };
type Muscled = Pick<Exercise, "name" | "aliases"> & Partial<Pick<Exercise, "slug" | "category" | "muscle_group" | "primary_muscles" | "secondary_muscles">>;

export type RegionVolume = { region: Region; sets: number; muscles: { muscle: Muscle; sets: number }[] };
export type WeekVolume = { start: string; total: number; regions: RegionVolume[] };

const DAY = 864e5;
const noon = (d: string) => Date.parse(`${d}T12:00:00Z`);
const shift = (d: string, days: number) => new Date(noon(d) + days * DAY).toISOString().slice(0, 10);

/** The Monday of the week a date (YYYY-MM-DD) falls in. */
export function weekStart(day: string): string {
  const dow = new Date(noon(day)).getUTCDay(); // 0 = Sunday
  return shift(day, -((dow + 6) % 7));
}

/** The muscles one set of an exercise counts for: its main muscles. The general "shoulders" tag counts as side delts unless a delt is named. */
function direct(ex: Muscled): Muscle[] {
  const { primary } = exerciseMuscles(ex);
  const delt = primary.some((m) => m === "front_delts" || m === "side_delts" || m === "rear_delts");
  return [...new Set(primary.flatMap((m): Muscle[] => (m === "shoulders" ? (delt ? [] : ["side_delts"]) : [m])))];
}

/** Volume for the week starting `start` (a Monday), from sets of any dates. */
export function weekVolume(sets: VolumeSet[], exercises: Map<string, Muscled>, start: string): WeekVolume {
  const end = shift(start, 7);
  const muscle = new Map<Muscle, number>();
  const region = new Map<Region, number>();
  const cache = new Map<string, Muscle[]>();
  let total = 0;
  for (const s of sets) {
    if (s.local_date < start || s.local_date >= end) continue;
    const ex = exercises.get(s.exercise_id);
    if (!ex) continue;
    const share = s.side === "left" || s.side === "right" ? 0.5 : 1;
    total += share;
    let w = cache.get(s.exercise_id);
    if (!w) cache.set(s.exercise_id, (w = direct(ex)));
    for (const m of w) muscle.set(m, (muscle.get(m) ?? 0) + share);
    for (const r of new Set(w.map((m) => REGION_OF[m]))) region.set(r, (region.get(r) ?? 0) + share);
  }
  return {
    start,
    total,
    regions: REGIONS.map((r) => ({
      region: r,
      sets: region.get(r) ?? 0,
      muscles: REGION_MUSCLES[r].map((m) => ({ muscle: m, sets: muscle.get(m) ?? 0 })),
    })),
  };
}

/** This week and the `count - 1` weeks before it, oldest first. */
export function recentWeeks(sets: VolumeSet[], exercises: Map<string, Muscled>, today: string, count: number): WeekVolume[] {
  const thisWeek = weekStart(today);
  return Array.from({ length: count }, (_, i) => weekVolume(sets, exercises, shift(thisWeek, -7 * (count - 1 - i))));
}

/** "12", "7.5": sets to one decimal, only when needed. */
export const formatSets = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
