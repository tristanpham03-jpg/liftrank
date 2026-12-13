import { describe, expect, it } from "vitest";
import { groupLibrary, saveFileName, sessionOf, type LibraryRecording, type LibrarySession } from "./library";

const rec = (id: string, over: Partial<LibraryRecording> = {}): LibraryRecording => ({
  id, exercise_id: "e", status: "ready", bytes: 100, reserved_bytes: 100, duration_s: 10, width: null, height: null,
  title: null, note: null, recorded_at: null, created_at: "2026-12-10T18:00:00Z", session_id: null, training_set_id: null,
  draft_ref: null, set: null, exercise: { name: "Barbell Bench Press", slug: "barbell-bench-press" }, ...over,
});
const set = (session_id: string | null) => ({ id: "s", local_date: "2026-12-09", set_number: 1, side: null, entered_weight: 225, entered_unit: "lb" as const, reps: 5, rir: 1, session_id });
const s1: LibrarySession = { id: "w1", day_name: "Push", local_date: "2026-12-10", status: "completed" };
const s2: LibrarySession = { id: "w2", day_name: "Legs", local_date: "2026-12-09", status: "completed" };

describe("video library", () => {
  it("groups by the recording's workout, or the set's, in newest-first order", () => {
    const items = [
      rec("a", { session_id: "w1" }),
      rec("b", { set: set("w2"), training_set_id: "s" }),
      rec("c", { session_id: "w1" }),
      rec("d", { created_at: "2026-12-01T18:00:00Z" }),
      rec("e", { session_id: "gone", created_at: "2026-12-01T19:00:00Z" }),
    ];
    const groups = groupLibrary(items, new Map([[s1.id, s1], [s2.id, s2]]), "UTC");
    expect(groups.map((g) => [g.title, g.items.map((r) => r.id)])).toEqual([
      ["Push", ["a", "c"]],
      ["Legs", ["b"]],
      ["Other videos", ["d", "e"]],
    ]);
    expect(groups[0].date).toBe("Dec 10, 2026");
    expect(groups[2].date).toBe("Dec 1, 2026");
  });

  it("prefers the recording's own workout over its set's", () => {
    expect(sessionOf(rec("x", { session_id: "w1", set: set("w2") }))).toBe("w1");
    expect(sessionOf(rec("x", { set: set(null) }))).toBeNull();
  });

  it("names saved files readably and safely", () => {
    expect(saveFileName({ id: "abcd1234", mime: "video/quicktime", title: null, recorded_at: "2026-12-03T10:00:00Z", created_at: "x", exercise: { name: "Barbell Bench Press" } })).toBe("Barbell-Bench-Press-2026-12-03-abcd.mov");
    expect(saveFileName({ id: "abcd1234", mime: "video/mp4", title: "../../etc/passwd 🔥", recorded_at: null, created_at: "2026-12-04T00:00:00Z", exercise: null })).toBe("etc-passwd-2026-12-04-abcd.mp4");
  });
});
