import { formatNumber, fromKg } from "./scoring";
import type { RankingMethod, WeightUnit } from "./types";

export type Rotation = "1x" | "2x" | "3x" | "infinite";
export type TemplateId = "ul" | "ppl" | "ap" | "arnold" | "full_body" | "fbeod" | "custom";

/** One slot in a day: the default exercise, plus swap options for the same slot (chosen per session). */
export type TemplateSlot = { slug: string; alts?: string[] };

export type TrainingTemplate = {
  id: TemplateId;
  name: string;
  short: string;
  /** Rotations that make sense for this split; the first is the default. */
  rotations: Rotation[];
  /** Working sets for every exercise (owner's rule: 2; Full Body: 1). */
  sets: number;
  /** Shown with the frequency choice. */
  frequencyNote?: string;
  days: { name: string; exercises: TemplateSlot[] }[];
};

const x = (slug: string, ...alts: string[]): TemplateSlot => (alts.length ? { slug, alts } : { slug });

// Owner's programming rules (docs/training-quality-review.md):
// - every back day: a wide-grip (frontal-plane) lat pulldown, a wide-grip or T-bar row, and a close-grip row or pulldown;
//   Kelso Shrug instead of rear-delt flys when there's a wide-grip row;
// - triceps: a cable extension plus a JM press (overhead extension or dips as swaps), not pushdowns by default;
// - biceps: a recline curl plus a reverse cable curl for the brachioradialis;
// - hinge: stiff-leg deadlift;
// - chest: one sternal (horizontal-adduction) exercise per day: a flat press and a pec deck/fly together are redundant.
//   Incline pressing (clavicular head) is separate.
const WIDE_PULLDOWN = x("lat-pulldown", "pull-up");
const WIDE_ROW = x("chest-supported-wide-grip-row", "t-bar-row");
const CLOSE_ROW = x("chest-supported-close-grip-row", "close-grip-lat-pulldown", "close-grip-lat-row");
const TRICEPS = [x("cable-triceps-extension"), x("jm-smith-press", "overhead-triceps-extension", "dip")];
const BICEPS = [x("recline-curl"), x("reverse-cable-curl")];
const STERNAL_CHEST = x("pec-deck", "machine-chest-press", "dumbbell-bench-press", "cable-fly");
const BICEPS_PULL = [x("recline-curl"), x("reverse-cable-curl", "hammer-curl")];
const LEGS: TemplateSlot[] = [
  x("seated-leg-curl", "lying-leg-curl"),
  x("hack-squat", "leg-press", "barbell-back-squat"),
  x("stiff-leg-deadlift"),
  x("leg-extension"),
  x("hip-adduction"),
  x("calf-raise"),
  x("cable-crunch", "machine-ab-crunch"),
];

/** Starter routines. Every exercise is a catalog slug; users can change all of it. */
export const TEMPLATES: TrainingTemplate[] = [
  {
    id: "ul",
    name: "Upper / Lower",
    short: "U/L",
    rotations: ["2x", "3x", "infinite"],
    sets: 2,
    days: [
      {
        name: "Upper",
        exercises: [
          x("incline-smith-press", "incline-dumbbell-bench-press"),
          WIDE_PULLDOWN,
          WIDE_ROW,
          CLOSE_ROW,
          x("machine-shoulder-press", "dumbbell-shoulder-press"),
          STERNAL_CHEST,
          x("cable-lateral-raise", "machine-lateral-raise"),
          x("kelso-shrug"),
          ...TRICEPS,
          ...BICEPS,
        ],
      },
      { name: "Lower", exercises: LEGS },
    ],
  },
  {
    id: "ppl",
    name: "Push / Pull / Legs",
    short: "PPL",
    rotations: ["1x", "2x", "infinite"],
    sets: 2,
    days: [
      {
        name: "Push",
        exercises: [
          x("incline-smith-press", "incline-dumbbell-bench-press"),
          STERNAL_CHEST,
          x("machine-shoulder-press"),
          x("cable-lateral-raise"),
          ...TRICEPS,
        ],
      },
      { name: "Pull", exercises: [WIDE_PULLDOWN, WIDE_ROW, CLOSE_ROW, x("kelso-shrug"), ...BICEPS_PULL] },
      { name: "Legs", exercises: LEGS },
    ],
  },
  {
    id: "ap",
    name: "Anterior / Posterior",
    short: "A/P",
    rotations: ["2x", "3x", "infinite"],
    sets: 2,
    // Owner's placement: pressing muscles and triceps on Anterior; pulling muscles and biceps on Posterior.
    days: [
      {
        name: "Anterior",
        exercises: [
          x("incline-smith-press", "incline-dumbbell-bench-press"),
          STERNAL_CHEST,
          x("machine-shoulder-press"),
          x("cable-lateral-raise"),
          x("hack-squat", "leg-press"),
          x("leg-extension"),
          x("hip-adduction"),
          ...TRICEPS,
          x("cable-crunch"),
        ],
      },
      {
        name: "Posterior",
        exercises: [WIDE_PULLDOWN, WIDE_ROW, CLOSE_ROW, x("kelso-shrug"), x("stiff-leg-deadlift"), x("seated-leg-curl"), ...BICEPS, x("calf-raise")],
      },
    ],
  },
  {
    id: "arnold",
    name: "Arnold Split",
    short: "Arnold",
    rotations: ["2x", "1x", "infinite"],
    sets: 2,
    days: [
      {
        name: "Chest / Back",
        exercises: [
          x("incline-smith-press"),
          STERNAL_CHEST,
          x("lat-pulldown"),
          WIDE_ROW,
          x("chest-supported-close-grip-row", "close-grip-lat-pulldown"),
          x("kelso-shrug"),
        ],
      },
      { name: "Shoulders / Arms", exercises: [x("machine-shoulder-press"), x("cable-lateral-raise"), ...TRICEPS, ...BICEPS_PULL] },
      { name: "Legs", exercises: LEGS },
    ],
  },
  {
    // One day that covers every muscle group, 1 set each (replaces "Full Body" A/B and "Full Body Every Other Day").
    id: "full_body",
    name: "Full Body",
    short: "Full Body",
    rotations: ["3x", "2x", "infinite"],
    sets: 1,
    frequencyNote: "Repeat it 2–3 times a week, or every other day.",
    days: [
      {
        name: "Full Body",
        exercises: [
          "hack-squat", "incline-smith-press", "lat-pulldown", "chest-supported-wide-grip-row", "chest-supported-close-grip-row",
          "stiff-leg-deadlift", "machine-shoulder-press", "cable-lateral-raise", "kelso-shrug", "leg-extension", "seated-leg-curl",
          "cable-triceps-extension", "jm-smith-press", "recline-curl", "reverse-cable-curl", "hip-adduction", "calf-raise", "cable-crunch",
        ].map((slug) => x(slug)),
      },
    ],
  },
  { id: "custom", name: "Custom Split", short: "Custom", rotations: ["infinite", "1x", "2x", "3x"], sets: 2, days: [{ name: "Day 1", exercises: [] }] },
];
// "fbeod" (Full Body Every Other Day) is no longer offered; existing saved splits with it keep working.

/**
 * A template day as routine entries: each slot's exercises share an alt_group (the first is the default);
 * a slot without swaps is a plain exercise. Exercises missing from the catalog are skipped.
 */
export function templateDayEntries(day: TrainingTemplate["days"][number], sets: number, idOf: (slug: string) => string | undefined) {
  const out: { exercise_id: string; set_count: number; alt_group?: number }[] = [];
  day.exercises.forEach((slot, i) => {
    const ids = [slot.slug, ...(slot.alts ?? [])].map(idOf).filter((id): id is string => Boolean(id));
    if (!ids.length) return;
    if (ids.length === 1) out.push({ exercise_id: ids[0], set_count: sets });
    else for (const id of ids) out.push({ exercise_id: id, set_count: sets, alt_group: i + 1 });
  });
  return out;
}

export const ROTATION_LABEL: Record<Rotation, string> = { "1x": "1x", "2x": "2x", "3x": "3x", infinite: "Rotate" };


/** "Upper → Lower → Upper → Lower", or "Upper → Lower → repeat". Frequency repeats days; it never copies them. */
export function rotationText(days: string[], rotation: Rotation, template?: TemplateId): string {
  if (!days.length) return "";
  if (template === "fbeod") return `${days.join(" → ")} → rest → repeat`;
  if (rotation === "infinite") return `${days.join(" → ")} → repeat`;
  const times = Number(rotation[0]);
  return Array.from({ length: times }, () => days).flat().join(" → ");
}

/** The day after the one you last trained, in order, wrapping around. */
export function nextDayIndex(dayIds: string[], lastDayId: string | null): number {
  const i = lastDayId ? dayIds.indexOf(lastDayId) : -1;
  return i < 0 ? 0 : (i + 1) % dayIds.length;
}

/** Exercises that matter most competitively: suggested first and the only ones with PR prompts. */
export const FEATURED_SLUGS: ReadonlySet<string> = new Set([
  "barbell-bench-press",
  "barbell-back-squat",
  "deadlift",
  "pull-up",
  "weighted-pull-up",
  "barbell-overhead-press",
  "incline-barbell-bench-press",
  "dumbbell-bench-press",
]);

export type TrainingSet = {
  id: string;
  exercise_id: string;
  day_id: string | null;
  set_number: number;
  entered_weight: number | null;
  entered_unit: WeightUnit | null;
  weight_kg: number | null;
  reps: number;
  score: number | null;
  is_ranked: boolean;
  local_date: string;
  performed_at: string;
  pr_dismissed: boolean;
  /** "left" / "right" for one-side sets; null or absent = bilateral (or logged before sides existed). */
  side?: Side | null;
  /** Reps in reserve (0-10); null/absent = not recorded (never assumed 0). Migration 0018. */
  rir?: number | null;
  /** The session it was saved in; null for sets logged before sessions. Migration 0018. */
  session_id?: string | null;
  /** Warm-up / drop set / to failure; absent or "normal" otherwise. Migration 0028. A warm-up is never ranked. */
  set_type?: SetType | null;
};

export type SetType = "normal" | "warmup" | "drop" | "failure";
export const SET_TYPES: SetType[] = ["normal", "warmup", "drop", "failure"];
export const SET_TYPE_NAME: Record<SetType, string> = { normal: "Normal set", warmup: "Warm-up", drop: "Drop set", failure: "To failure" };
export const isWarmup = (t: SetType | null | undefined) => t === "warmup";

/**
 * What each set is called, in order: warm-ups are "W", every other set is numbered 1, 2, 3… among the
 * non-warm-up sets (so marking a warm-up never shifts what "set 1" means).
 */
export function setLabels(types: (SetType | null | undefined)[]): string[] {
  let n = 0;
  return types.map((t) => (isWarmup(t) ? "W" : String(++n)));
}

/**
 * "The same set last time" for each of today's sets: warm-ups pair with last time's warm-ups and working sets
 * with working sets, each in order. `previous` is one side's sets from one earlier day.
 */
export function pairWithPrevious<P extends Pick<TrainingSet, "set_number" | "set_type">>(types: (SetType | null | undefined)[], previous: P[]): (P | null)[] {
  const sorted = [...previous].sort((a, b) => a.set_number - b.set_number);
  const warm = sorted.filter((s) => isWarmup(s.set_type));
  const work = sorted.filter((s) => !isWarmup(s.set_type));
  let w = 0;
  let k = 0;
  return types.map((t) => (isWarmup(t) ? (warm[w++] ?? null) : (work[k++] ?? null)));
}

export type Side = "left" | "right";
export const SIDE_LABEL: Record<Side, string> = { left: "Left", right: "Right" };

/** A set's weight in the viewer's unit: exactly as typed when units match. */
export function setWeight(s: Pick<TrainingSet, "entered_weight" | "entered_unit" | "weight_kg">, unit: WeightUnit): number | null {
  if (s.entered_weight == null || s.weight_kg == null) return null;
  if (s.entered_unit === unit) return Number(s.entered_weight);
  return Math.round(fromKg(Number(s.weight_kg), unit) * 2) / 2;
}

/** "185 × 8", "+25 × 6" for added load, "12 reps" for bodyweight. */
export function formatSet(
  s: Pick<TrainingSet, "entered_weight" | "entered_unit" | "weight_kg" | "reps">,
  method: RankingMethod,
  unit: WeightUnit,
  /** withUnit: "240 lb × 6"; per-dumbbell weights read "70 lb each × 8". */
  opts?: { withUnit?: boolean; convention?: string },
): string {
  const w = setWeight(s, unit);
  if (method === "max_reps" || w == null) return `${s.reps} ${s.reps === 1 ? "rep" : "reps"}`;
  const label = opts?.withUnit ? ` ${unit}${opts.convention === "per_dumbbell" ? " each" : ""}` : "";
  return `${method === "added_load_e1rm" ? "+" : ""}${formatNumber(w)}${label} × ${s.reps}`;
}

/** Exercises that can be ranked on boards (training-only ones, like Bicep Supination, can't). */
export const isRankable = (e: { ranking_method: string }) => e.ranking_method !== "none";

/**
 * Whether a set beats the same set last time: a higher estimated one-rep max for loaded lifts (more weight,
 * or more reps at the same weight), more reps for bodyweight. Weights are in the same unit. Equal is not better.
 */
export function beatsPrevious(bodyweight: boolean, prev: { weight: number | null; reps: number } | null, cur: { weight: number | null; reps: number }): boolean {
  if (!prev || !(cur.reps > 0)) return false;
  if (bodyweight) return cur.reps > prev.reps;
  if (prev.weight == null || cur.weight == null || !(cur.weight > 0)) return false;
  const e1rm = (w: number, r: number) => (r === 1 ? w : (w * (30 + r)) / 30);
  return e1rm(cur.weight, cur.reps) > e1rm(prev.weight, prev.reps) + 1e-6;
}

/** How a set changed against the same set last time, in the viewer's unit: `weight` and `reps` deltas (either may be negative). */
export type SetChange = { weight: number; reps: number };

/**
 * The change to show on a set, or null when it didn't go up. Shown when it's heavier than last time, or a better set
 * overall (beatsPrevious); a heavier set with fewer reps still shows (+10 lb, −2 reps). Bodyweight: more reps only.
 */
export function setImprovement(bodyweight: boolean, prev: { weight: number | null; reps: number } | null, cur: { weight: number | null; reps: number }): SetChange | null {
  if (!prev || !(cur.reps > 0)) return null;
  const reps = cur.reps - prev.reps;
  if (bodyweight) return reps > 0 ? { weight: 0, reps } : null;
  if (prev.weight == null || cur.weight == null || !(cur.weight > 0)) return null;
  const weight = Math.round((cur.weight - prev.weight) * 100) / 100;
  return weight > 0 || beatsPrevious(false, prev, cur) ? { weight, reps } : null;
}
