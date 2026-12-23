import { describe, expect, it } from "vitest";
import type { PSet } from "@/lib/progress";
import type { Exercise } from "@/lib/types";
import { isBroad, photoAudienceLabel, photoUrl, pickPair, smallPath, trainingBetween, windowOf, windowsFor, type ProgressPhoto } from "./progress";

const photo = (id: string, taken_on: string, pose: ProgressPhoto["pose"] = "front"): ProgressPhoto => ({ id, user_id: "u", path: `u/${id}.webp`, width: 3, height: 4, pose, taken_on, audience: null });
const ex = (id: string, method: Exercise["ranking_method"], muscle: string) => ({ id, name: id, slug: id, category: "legs", muscle_group: muscle, ranking_method: method }) as unknown as Exercise;
const exercises = new Map([ex("squat", "e1rm", "Quads"), ex("rdl", "e1rm", "Hamstrings"), ex("pullup", "max_reps", "Lats")].map((e) => [e.id, e]));
let n = 0;
const set = (exercise_id: string, local_date: string, lb: number, reps = 1, side: "left" | "right" | null = null): PSet => ({
  id: String(n++), exercise_id, local_date, set_number: 1, entered_weight: lb, entered_unit: "lb", weight_kg: lb * 0.45359237, reps, score: lb * 0.45359237 * (reps === 1 ? 1 : 1 + reps / 30), is_ranked: true, side, rir: null, session_id: null,
});
const THEN = "2026-03-01";
const NOW = "2026-12-20";
const between = (sets: PSet[], first: string | null = "2025-01-01", then = THEN, now = NOW) => trainingBetween(sets, exercises, "lb", then, now, first);

describe("progress photos", () => {
  it("are private by default and named for what they are", () => {
    expect(photoAudienceLabel(null)).toBe("Only you");
    expect([null, "friends", "followers", "community"].map((a) => isBroad(a as never))).toEqual([false, false, true, true]);
    expect(smallPath("u/p.webp")).toBe("u/p-s.webp");
    expect(photoUrl("u/p.jpg", true)).toBe("/photos/file/u/p-s.jpg");
  });

  it("compares the first and latest of a pose, older on the left", () => {
    const all = [photo("c", "2026-12-20"), photo("a", "2026-03-01"), photo("b", "2026-07-19"), photo("s", "2026-01-01", "side")];
    const ids = (a?: string, b?: string) => pickPair(all, "front", a, b)?.map((p) => p.id);
    expect(ids()).toEqual(["a", "c"]);
    expect(ids("c", "b")).toEqual(["b", "c"]);
    expect(ids("b", "b")).toEqual(["a", "b"]);
    expect(ids("a", "a")).toEqual(["a", "c"]);
    expect(ids("s", "gone")).toEqual(["a", "c"]);
    expect(pickPair(all, "side")).toBeNull();
  });
});

describe("the training between two photos", () => {
  it("looks at the four weeks up to and including each day", () => {
    expect(windowOf(THEN)).toEqual({ from: "2026-02-02", to: THEN });
    const r = between([set("squat", "2026-02-01", 500), set("squat", "2026-02-02", 160), set("squat", THEN, 162), set("squat", "2026-06-01", 400), set("squat", NOW, 239), set("squat", "2026-12-21", 600)]);
    expect(r).toMatchObject({ ok: true, strength: [{ label: "squat", before: 162, after: 239 }] });
  });

  it("averages sets a week and shows a drop as a drop", () => {
    const many = (day: string, count: number) => Array.from({ length: count }, () => set("squat", day, 100));
    const r = between([...many(THEN, 12), ...many(NOW, 6)]);
    if (!r.ok) throw new Error("expected numbers");
    expect(r.volume.find((v) => v.label === "Quads")).toMatchObject({ before: 3, after: 1.5 });
  });

  it("only compares like for like: same exercise, same side, no 1RM for rep-ranked moves", () => {
    const r = between([set("squat", THEN, 100), set("rdl", NOW, 100), set("squat", NOW, 110, 1, "left"), set("pullup", THEN, 0, 8), set("pullup", NOW, 0, 12)]);
    expect(r).toMatchObject({ ok: true, strength: [] });
  });

  it("says why when there's nothing fair to compare", () => {
    const sets = [set("squat", THEN, 100), set("squat", NOW, 120)];
    expect(between(sets, "2025-01-01", "2026-12-01", NOW)).toEqual({ ok: false, why: "close" });
    expect(between([sets[1]], "2026-11-30")).toEqual({ ok: false, why: "early" });
    expect(between([sets[1]])).toEqual({ ok: false, why: "none" });
    expect(between([sets[0]], THEN)).toEqual({ ok: false, why: "none" }); // nothing before the later photo
    expect(between([], null)).toEqual({ ok: false, why: "none" });
  });

  it("uses the first four weeks of logging for someone who started around their first photo", () => {
    expect(windowsFor(THEN, NOW, "2026-02-20")).toEqual({ before: { from: "2026-02-20", to: "2026-03-19" }, after: windowOf(NOW), started: true });
    expect(windowsFor(THEN, NOW, "2026-03-29").started).toBe(true);
    expect(windowsFor(THEN, NOW, "2026-03-30")).toMatchObject({ before: windowOf(THEN), started: false });
    expect(windowsFor(THEN, NOW, "2026-02-02").started).toBe(false);
    const week = (day: string, lb: number, sets: number) => Array.from({ length: sets }, () => set("squat", day, lb));
    const r = between([...week("2026-02-20", 100, 4), ...week("2026-03-15", 110, 4), ...week("2026-03-25", 130, 9), ...week(NOW, 120, 12)], "2026-02-20");
    expect(r).toMatchObject({ ok: true, started: true, strength: [{ before: 110, after: 120 }] });
    if (r.ok) expect(r.volume.find((v) => v.label === "Quads")).toMatchObject({ before: 2, after: 3 });
    // …unless that runs into the later photo's four weeks.
    expect(between(week(NOW, 120, 1), "2026-03-20", THEN, "2026-04-25")).toEqual({ ok: false, why: "close" });
  });
});
