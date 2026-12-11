/**
 * The active workout as an iOS Live Activity (Lock Screen and Dynamic Island), in the SBLift iPhone app only.
 * The app's SBLiftLiveActivity plugin (ios-app/ios/App/App/SBLiftLiveActivityPlugin.swift) draws it; in browsers
 * every call here does nothing. The activity's timer runs by itself from the session's start, so it's only
 * updated when the sets or the current exercise change, and only while SBLift is open (no push updates).
 */
import { blockRows, type Draft } from "@/lib/session";
import { nativeCall } from "@/lib/native";

export type WorkoutProgress = { exercise: string; setsDone: number; setsTotal: number };

/**
 * Sets done (a set counts once reps are in for every side), total sets, and the exercise being worked on:
 * the last one with a set done, or the next unfinished one after it once it's complete. Before any set: the first.
 */
export function workoutProgress(draft: Draft, nameOf: (exerciseId: string) => string): WorkoutProgress {
  let setsDone = 0;
  let setsTotal = 0;
  const done: number[] = [];
  for (const block of draft.blocks) {
    const rows = blockRows(block);
    let n = 0;
    for (let set = 1; set <= block.setCount; set++) {
      const sides = rows.filter((r) => r.n === set);
      if (sides.length && sides.every((r) => (block.values[r.key]?.r ?? "").trim() !== "")) n++;
    }
    done.push(n);
    setsDone += n;
    setsTotal += block.setCount;
  }
  const last = done.reduce((at, n, i) => (n > 0 ? i : at), -1);
  let current = last === -1 ? 0 : last;
  if (last !== -1 && done[last] >= draft.blocks[last].setCount) {
    const next = draft.blocks.findIndex((b, i) => i > last && done[i] < b.setCount);
    if (next !== -1) current = next;
  }
  const block = draft.blocks[current];
  return { exercise: block ? nameOf(block.exerciseId) : "", setsDone, setsTotal };
}

const PLUGIN = "SBLiftLiveActivity";

/** Start or update the workout's Live Activity (one per session; older ones are ended). */
export function liveActivitySync(workout: { sessionId: string; name: string; startedAt: number; lastSetAt?: number } & WorkoutProgress) {
  void nativeCall(PLUGIN, "sync", workout)?.catch(() => {});
}

/** End the session's Live Activity: the workout was saved or discarded. */
export function liveActivityEnd(sessionId: string) {
  void nativeCall(PLUGIN, "end", { sessionId })?.catch(() => {});
}

/** The sessions that currently have a Live Activity on this phone (empty in a browser or when unsupported). */
export async function liveActivitySessions(): Promise<string[]> {
  try {
    const res = (await nativeCall(PLUGIN, "status")) as { sessions?: unknown } | null;
    return Array.isArray(res?.sessions) ? res.sessions.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

/** End every Live Activity except the active session's (all of them when there's no active session). */
export function liveActivityReconcile(activeSessionId: string | null) {
  void nativeCall(PLUGIN, "reconcile", { activeSessionId })?.catch(() => {});
}
