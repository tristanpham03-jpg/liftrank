import { withTwins } from "./exercise-loading";

/**
 * How much one set of each exercise counts toward each muscle's weekly volume: 1 for a muscle the
 * exercise trains as a main mover, ½ for one it trains meaningfully as a helper. Kept separate from
 * the search tags (exercise-muscles.ts) because volume follows training rules, not search words:
 *
 * - Back is lats (upper and lower), traps, rear delts and erectors. Close-grip lat work biases the
 *   upper lats; wide and regular grip lat work the lower lats.
 * - Wide (flared-elbow) rows: 1 rear delts and 1 traps. Sagittal (elbows-in) rows: ½ rear delts.
 * - Stiff-leg and Romanian deadlifts: 1 erectors.
 * - Shoulder presses: 1 front delts, ½ side delts. A top-half press is front delts only.
 *
 * Exercises missing here (custom ones) count 1 for each main muscle from their tags.
 */
export type VolumeMuscle =
  | "chest" | "upper_chest"
  | "upper_lats" | "lower_lats" | "traps" | "rear_delts" | "erectors"
  | "front_delts" | "side_delts"
  | "biceps" | "triceps" | "forearms"
  | "quads" | "hamstrings" | "glutes" | "calves" | "adductors" | "abductors"
  | "abs" | "obliques";

type W = Partial<Record<VolumeMuscle, number>>;

const PRESS: W = { chest: 1, front_delts: 0.5, triceps: 0.5 };
const INCLINE: W = { upper_chest: 1, front_delts: 0.5, triceps: 0.5 };
const OHP: W = { front_delts: 1, side_delts: 0.5, triceps: 0.5 };
const SAGITTAL_ROW: W = { lower_lats: 1, traps: 1, rear_delts: 0.5, biceps: 0.5 };
const LAT_ROW: W = { lower_lats: 1, rear_delts: 0.5, biceps: 0.5 };
const WIDE_ROW: W = { rear_delts: 1, traps: 1, biceps: 0.5 };
const PULLDOWN: W = { lower_lats: 1, biceps: 0.5 };
const CLOSE_PULLDOWN: W = { upper_lats: 1, biceps: 0.5 };
const HINGE: W = { hamstrings: 1, glutes: 1, erectors: 1 };
const SQUAT: W = { quads: 1, glutes: 1, adductors: 0.5 };
const CURL: W = { biceps: 1 };
const LATERAL: W = { side_delts: 1 };

export const EXERCISE_VOLUME: Record<string, W> = withTwins({
  // Chest
  "barbell-bench-press": PRESS,
  "dumbbell-bench-press": PRESS,
  "smith-machine-bench-press": PRESS,
  "machine-chest-press": PRESS,
  "smith-decline-press": PRESS,
  "incline-barbell-bench-press": INCLINE,
  "incline-dumbbell-bench-press": INCLINE,
  "incline-smith-press": INCLINE,
  "incline-machine-chest-press": INCLINE,
  "pec-deck": { chest: 1 },
  "cable-fly": { chest: 1 },
  "high-to-low-cable-fly": { chest: 1 },
  "low-to-high-cable-fly": { upper_chest: 1 },
  dip: { chest: 1, triceps: 1, front_delts: 0.5 },
  "weighted-dip": { chest: 1, triceps: 1, front_delts: 0.5 },
  "push-up": PRESS,
  // Back
  "lat-pulldown": PULLDOWN,
  "pull-up": PULLDOWN,
  "weighted-pull-up": PULLDOWN,
  "close-grip-lat-pulldown": CLOSE_PULLDOWN,
  "chin-up": { upper_lats: 1, biceps: 1 },
  "weighted-chin-up": { upper_lats: 1, biceps: 1 },
  "keenan-flaps": { lower_lats: 1 },
  "barbell-row": { ...SAGITTAL_ROW, erectors: 0.5 },
  "t-bar-row": { ...SAGITTAL_ROW, erectors: 0.5 },
  "chest-supported-row": SAGITTAL_ROW,
  "seated-cable-row": SAGITTAL_ROW,
  "machine-row": SAGITTAL_ROW,
  "chest-supported-close-grip-row": SAGITTAL_ROW,
  "close-grip-lat-row": LAT_ROW,
  "machine-close-grip-lat-row": LAT_ROW,
  "chest-supported-wide-grip-row": WIDE_ROW,
  "kelso-shrug": { traps: 1 },
  "face-pull": { rear_delts: 1, traps: 0.5 },
  "rear-delt-fly": { rear_delts: 1 },
  deadlift: { glutes: 1, hamstrings: 1, erectors: 1, quads: 0.5, traps: 0.5, forearms: 0.5 },
  "romanian-deadlift": HINGE,
  "stiff-leg-deadlift": HINGE,
  "smith-romanian-deadlift": HINGE,
  "back-extension": { erectors: 1, glutes: 1, hamstrings: 0.5 },
  "weighted-back-extension": { erectors: 1, glutes: 1, hamstrings: 0.5 },
  // Shoulders
  "barbell-overhead-press": OHP,
  "dumbbell-shoulder-press": OHP,
  "machine-shoulder-press": OHP,
  "smith-shoulder-press": OHP,
  "top-half-shoulder-press": { front_delts: 1 },
  "dumbbell-front-raise": { front_delts: 1 },
  "lateral-raise": LATERAL,
  "cable-lateral-raise": LATERAL,
  "machine-lateral-raise": LATERAL,
  "behind-the-back-cable-lateral-raise": LATERAL,
  "cuffed-cable-lateral-raise": LATERAL,
  // Arms
  "barbell-curl": CURL,
  "ez-bar-curl": CURL,
  "preacher-curl": CURL,
  "machine-preacher-curl": CURL,
  "dumbbell-preacher-curl": CURL,
  "dumbbell-curl": CURL,
  "incline-dumbbell-curl": CURL,
  "cable-curl": CURL,
  "recline-curl": CURL,
  "bicep-supination": CURL,
  "hammer-curl": { biceps: 1, forearms: 0.5 },
  "reverse-cable-curl": { forearms: 1, biceps: 0.5 },
  "tnf-reverse-curl": { forearms: 1 },
  "cable-wrist-curl": { forearms: 1 },
  "triceps-pushdown": { triceps: 1 },
  "overhead-triceps-extension": { triceps: 1 },
  "skull-crusher": { triceps: 1 },
  "cable-triceps-extension": { triceps: 1 },
  "jm-smith-press": { triceps: 1, chest: 0.5 },
  // Legs
  "barbell-back-squat": SQUAT,
  "smith-squat": SQUAT,
  "bulgarian-split-squat": SQUAT,
  "smith-split-squat": SQUAT,
  "front-squat": { quads: 1, glutes: 0.5 },
  "hack-squat": { quads: 1, glutes: 0.5 },
  "leg-press": { quads: 1, glutes: 0.5 },
  "leg-extension": { quads: 1 },
  "seated-leg-curl": { hamstrings: 1 },
  "lying-leg-curl": { hamstrings: 1 },
  "smith-hip-thrust": { glutes: 1, hamstrings: 0.5 },
  "calf-raise": { calves: 1 },
  "hip-abduction": { abductors: 1 },
  "hip-adduction": { adductors: 1 },
  // Core
  "cable-crunch": { abs: 1 },
  "standing-cable-crunch": { abs: 1 },
  "machine-ab-crunch": { abs: 1 },
  "hanging-leg-raise": { abs: 1 },
  "hanging-knee-raise": { abs: 1 },
  "weighted-decline-sit-up": { abs: 1 },
});
