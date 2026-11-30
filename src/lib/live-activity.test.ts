import { afterEach, describe, expect, it, vi } from "vitest";
import { newBlock, newDraft, type DraftBlock } from "./session";
import { liveActivityEnd, liveActivitySessions, liveActivitySync, workoutProgress } from "./live-activity";

const names: Record<string, string> = { squat: "Hack Squat", press: "Incline Press", curl: "Cable Curl" };
const nameOf = (id: string) => names[id];
const withReps = (b: DraftBlock, keys: string[]) => ({ ...b, values: Object.fromEntries(keys.map((k) => [k, { w: "100", r: "8", rir: "" }])) });

describe("workoutProgress", () => {
  it("starts on the first exercise with nothing done", () => {
    const d = newDraft([newBlock("a", "squat", 2, false), newBlock("b", "press", 3, false)]);
    expect(workoutProgress(d, nameOf)).toEqual({ exercise: "Hack Squat", setsDone: 0, setsTotal: 5 });
  });

  it("counts a set once reps are in (weight alone doesn't count)", () => {
    const b = newBlock("a", "squat", 3, false);
    const d = newDraft([{ ...b, values: { "1": { w: "100", r: "5", rir: "" }, "2": { w: "100", r: "", rir: "" } } }]);
    expect(workoutProgress(d, nameOf).setsDone).toBe(1);
  });

  it("needs both sides for a unilateral set", () => {
    const b = newBlock("a", "curl", 2, true);
    expect(workoutProgress(newDraft([withReps(b, ["1L"])]), nameOf).setsDone).toBe(0);
    expect(workoutProgress(newDraft([withReps(b, ["1L", "1R"])]), nameOf).setsDone).toBe(1);
  });

  it("moves to the next unfinished exercise once the current one is complete", () => {
    const d = newDraft([withReps(newBlock("a", "squat", 2, false), ["1", "2"]), newBlock("b", "press", 2, false), newBlock("c", "curl", 1, false)]);
    expect(workoutProgress(d, nameOf)).toEqual({ exercise: "Incline Press", setsDone: 2, setsTotal: 5 });
  });

  it("follows the exercise being worked on, even out of order", () => {
    const d = newDraft([newBlock("a", "squat", 2, false), newBlock("b", "press", 2, false), withReps(newBlock("c", "curl", 3, false), ["1"])]);
    expect(workoutProgress(d, nameOf).exercise).toBe("Cable Curl");
  });

  it("stays on the last exercise when everything is done, and handles an empty workout", () => {
    const d = newDraft([withReps(newBlock("a", "squat", 1, false), ["1"]), withReps(newBlock("b", "press", 1, false), ["1"])]);
    expect(workoutProgress(d, nameOf)).toEqual({ exercise: "Incline Press", setsDone: 2, setsTotal: 2 });
    expect(workoutProgress(newDraft([]), nameOf)).toEqual({ exercise: "", setsDone: 0, setsTotal: 0 });
  });
});

describe("Live Activity bridge", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("does nothing in a browser", async () => {
    expect(() => liveActivitySync({ sessionId: "s", name: "Upper", startedAt: 0, exercise: "", setsDone: 0, setsTotal: 0 })).not.toThrow();
    expect(() => liveActivityEnd("s")).not.toThrow();
    expect(await liveActivitySessions()).toEqual([]);
  });

  it("calls the app's plugin and tolerates failures", async () => {
    const nativePromise = vi.fn(async (_p: string, method: string) => {
      if (method === "status") return { sessions: ["s1", 3] };
      throw new Error("not available");
    });
    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true, nativePromise } });
    liveActivitySync({ sessionId: "s1", name: "Upper", startedAt: 1, exercise: "Hack Squat", setsDone: 1, setsTotal: 5 });
    expect(nativePromise).toHaveBeenCalledWith("SBLiftLiveActivity", "sync", expect.objectContaining({ sessionId: "s1", setsDone: 1 }));
    expect(await liveActivitySessions()).toEqual(["s1"]);
  });
});
