import { MUSCLE_LABEL, weekVolume } from "@/lib/muscle-volume";
import { series, shiftDate, sidesIn, type PSet } from "@/lib/progress";
import type { Exercise, WeightUnit } from "@/lib/types";
import { audienceLabel } from "./rules";
import type { Audience } from "./types";

/** Progress photos: dated, with a pose, and only yours to see until you share one (docs/community-v1/progress.sql). */
export type Pose = "front" | "side" | "back";
/** null = Only you. */
export type PhotoAudience = Audience | null;
export type ProgressPhoto = { id: string; user_id: string; path: string; width: number; height: number; pose: Pose; taken_on: string; audience: PhotoAudience };

export const PHOTO_COLUMNS = "id, user_id, path, width, height, pose, taken_on, audience";
export const PROGRESS_BUCKET = "progress-photos";
export const POSES: { value: Pose; label: string }[] = [
  { value: "front", label: "Front" },
  { value: "side", label: "Side" },
  { value: "back", label: "Back" },
];
export const PHOTO_AUDIENCES: { value: PhotoAudience; label: string; explain: string }[] = [
  { value: null, label: "Only you", explain: "Nobody else can see it, or tell that it’s here." },
  { value: "friends", label: "Friends", explain: "Only friends you’ve accepted." },
  { value: "followers", label: "Followers", explain: "Your friends, plus anyone who follows your public profile." },
  { value: "community", label: "Community", explain: "Anyone signed in to SBLift." },
];
export const poseLabel = (p: Pose) => POSES.find((x) => x.value === p)?.label ?? p;
export const photoAudienceLabel = (a: PhotoAudience) => (a ? audienceLabel(a) : "Only you");
/** Beyond Friends needs an explicit yes, as for a physique post. */
export const isBroad = (a: PhotoAudience) => a === "followers" || a === "community";

/** The small copy a grid shows, stored next to the photo. */
export const smallPath = (path: string) => path.replace(/\.(webp|jpg)$/, "-s.$1");
/** A photo's address in the app, which checks access on every request. */
export const photoUrl = (path: string, small = false) => `/photos/file/${small ? smallPath(path) : path}`;

/**
 * The two photos to compare, older first: the ones asked for, or the first and latest of that pose.
 * Null when the pose has fewer than two.
 */
export function pickPair(photos: ProgressPhoto[], pose: Pose, a?: string, b?: string): [ProgressPhoto, ProgressPhoto] | null {
  const list = photos.filter((p) => p.pose === pose).sort((x, y) => x.taken_on.localeCompare(y.taken_on));
  if (list.length < 2) return null;
  let first = list.find((p) => p.id === a) ?? list[0];
  let last = list.find((p) => p.id === b) ?? list.at(-1)!;
  if (first.id === last.id) [first, last] = first.id === list[0].id ? [first, list.at(-1)!] : [list[0], last];
  return list.indexOf(first) <= list.indexOf(last) ? [first, last] : [last, first];
}

// ───────────── The training behind the change ─────────────

/** Each photo stands for the four weeks up to and including its day. */
export const WINDOW_DAYS = 28;
export type Window = { from: string; to: string };
export const windowOf = (day: string): Window => ({ from: shiftDate(day, -(WINDOW_DAYS - 1)), to: day });
/**
 * The four weeks each photo stands for. Someone who started logging around their first photo has little or nothing
 * before it, so that photo stands for their first four weeks of logging instead (`started`).
 */
export function windowsFor(then: string, now: string, firstDay: string | null): { before: Window; after: Window; started: boolean } {
  const before = windowOf(then);
  const started = firstDay != null && firstDay > before.from && firstDay <= shiftDate(then, WINDOW_DAYS);
  return { before: started ? { from: firstDay, to: shiftDate(firstDay, WINDOW_DAYS - 1) } : before, after: windowOf(now), started };
}

export type Change = { key: string; label: string; before: number; after: number };
export type Training =
  | { ok: true; started: boolean; strength: Change[]; volume: Change[] }
  /** close: the photos' four weeks overlap. early: logging started well after the first photo. none: no sets in one of them. */
  | { ok: false; why: "close" | "early" | "none" };

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * What changed in training between two photos: best estimated 1RM per exercise (and side), and average sets a week
 * per muscle, in each photo's four weeks (windowsFor). Only like for like: an exercise needs a figure in both.
 * `firstDay`: the first day this person logged anything.
 */
export function trainingBetween(sets: PSet[], exercises: Map<string, Exercise>, unit: WeightUnit, then: string, now: string, firstDay: string | null): Training {
  const { before: a, after: b, started } = windowsFor(then, now, firstDay);
  if (b.from <= a.to) return { ok: false, why: "close" };
  const inside = (w: { from: string; to: string }) => sets.filter((s) => s.local_date >= w.from && s.local_date <= w.to && exercises.has(s.exercise_id));
  const before = inside(a);
  const after = inside(b);
  if (!before.length || !after.length) return { ok: false, why: !before.length && firstDay && firstDay > a.to ? "early" : "none" };

  const strength: (Change & { n: number })[] = [];
  for (const id of new Set(after.map((s) => s.exercise_id))) {
    const ex = exercises.get(id)!;
    if (ex.ranking_method !== "e1rm" && ex.ranking_method !== "added_load_e1rm") continue;
    const x = before.filter((s) => s.exercise_id === id);
    const y = after.filter((s) => s.exercise_id === id);
    for (const side of sidesIn(y)) {
      const best = (list: PSet[]) => Math.max(...series(list, ex.ranking_method, unit, "e1rm", side).map((p) => p.value));
      const [from, to] = [best(x), best(y)];
      if (!Number.isFinite(from) || !Number.isFinite(to)) continue;
      strength.push({ key: `${id}-${side ?? "both"}`, label: side ? `${ex.name}, ${side}` : ex.name, before: from, after: to, n: x.length + y.length });
    }
  }
  strength.sort((p, q) => q.n - p.n || p.label.localeCompare(q.label));

  const volume: Change[] = [];
  const per = (w: Window, list: PSet[]) =>
    new Map(weekVolume(list, exercises, w.from, WINDOW_DAYS).regions.flatMap((r) => r.muscles).map((m) => [m.muscle, round1((m.sets * 7) / WINDOW_DAYS)]));
  const was = per(a, before);
  for (const [muscle, n] of per(b, after)) {
    const old = was.get(muscle) ?? 0;
    if (n || old) volume.push({ key: muscle, label: MUSCLE_LABEL[muscle], before: old, after: n });
  }
  volume.sort((p, q) => Math.max(q.before, q.after) - Math.max(p.before, p.after) || p.label.localeCompare(q.label));
  return { ok: true, started, strength: strength.slice(0, 6).map(({ key, label, before: x, after: y }) => ({ key, label, before: x, after: y })), volume: volume.slice(0, 8) };
}
