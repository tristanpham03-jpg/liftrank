"use client";

import { menuContent, menuDanger, menuItem, menuSeparator } from "@/components/ui/menu-styles";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Check, ChevronRight, MoreHorizontal, Plus, Minus, Split, StickyNote, Timer, Video } from "lucide-react";
import { deleteRecording, listRecordings, updateRecording } from "@/app/(app)/recordings/actions";
import { AddRecordingDialog, type TargetOption } from "@/components/recordings/add-recording";
import { useUploads } from "@/components/recordings/upload-manager";
import type { Recording } from "@/lib/recordings/types";
import { toggleFavorite } from "@/app/(app)/lift/actions";
import { ExercisePicker } from "@/components/lifts/exercise-picker";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { cn } from "@/lib/cn";
import { shortDay, todayLocal } from "@/lib/dates";
import { formatNumber } from "@/lib/scoring";
import { ChangeTag } from "@/components/training/change-tag";
import {
  EMPTY_ROW,
  alsoOption,
  blockHasInput,
  blockRows,
  differsFromRoutine,
  doneRows,
  draftRowRef,
  draftToRoutine,
  draftToSets,
  normalizeRoutine,
  newBlock,
  isOwnSave,
  mergeDrafts,
  newDraft,
  parseDraft,
  restoreLocal,
  rowHasInput,
  sameBlocks,
  sameEdit,
  stampEdit,
  switchOption,
  withSlotOptions,
  type Draft,
  type DraftBlock,
  type RowError,
  type RoutineItem,
  type RowValues,
  type StoredDraft,
} from "@/lib/session";
import { SET_TYPE_NAME, SET_TYPES, formatSet, isWarmup, pairWithPrevious, setImprovement, setLabels, setWeight, type SetType, type Side, type TrainingSet } from "@/lib/training";
import type { Previous } from "@/lib/training-previous";
import type { Exercise, WeightUnit } from "@/lib/types";
import { hapticError, hapticSuccess, hapticTap } from "@/lib/native";
import { liveActivityEnd, liveActivitySync, workoutProgress } from "@/lib/live-activity";
import { setCurrentSession } from "@/lib/current-session";
import { discardSession, dismissTip, finishSession, getPrevious, saveDay, saveDraft, setExerciseNote, setUnilateral } from "./actions";

type Props = {
  session: { id: string; dayName: string; startedAt: string; draft: unknown; version: number };
  /** The saved routine day this session came from (null if that day was deleted since). */
  routine: { dayId: string; name: string; exercises: RoutineItem[] } | null;
  catalog: Exercise[];
  unit: WeightUnit;
  recentIds: string[];
  favoriteIds: string[];
  previous: Record<string, Previous>;
  /** Routine notes (private, per exercise). */
  notes: Record<string, string>;
  /** From My Exercises: add this exercise to the session (this session only). */
  addExerciseId?: string | null;
  /** One-time explainers this account has already dismissed (tip keys). */
  seenTips?: string[];
  /** The optional rest timer (Settings → Training): seconds to count down after each set; null = off. */
  restSeconds?: number | null;
};

const noSubscribe = () => () => {};
/** Called from event handlers (a value typed into a set), never during render. */
const stampNow = () => Date.now();

/**
 * The active session. Rendered on the client only, because the draft may be
 * newer on this device (localStorage) than on the server.
 */
export function ActiveSession(props: Props) {
  const client = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!client) return <p className="py-10 text-center text-sm text-fg-3">Loading your session…</p>;
  return <SessionEditor {...props} />;
}

type Sync = "saved" | "saving" | "device" | "merged";

function SessionEditor({ session, routine: routineProp, catalog, unit, recentIds, favoriteIds, previous: initialPrevious, notes: initialNotes, addExerciseId, seenTips = [], restSeconds = null }: Props) {
  const router = useRouter();
  // The saved routine as this session knows it: what the page came with, then what this session saved to it
  // (or a newer copy when the page re-renders). Building on the page's copy alone could save over an alternative
  // added a moment earlier, because the page doesn't always re-render with the new routine in between.
  const [routine, setRoutine] = useState(routineProp);
  const [routineSeen, setRoutineSeen] = useState(routineProp);
  if (routineProp !== routineSeen) {
    setRoutineSeen(routineProp);
    setRoutine(routineProp);
  }
  const storageKey = `lr.session.${session.id}`;
  const byId = useMemo(() => new Map(catalog.map((e) => [e.id, e])), [catalog]);
  const [dialog, ask] = useConfirm();

  // Server draft, unless this device has a newer copy (see restoreLocal).
  const [initial] = useState<StoredDraft & { by: string }>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const local = raw ? restoreLocal(JSON.parse(raw), session) : null;
      // Carrying on from this device's copy keeps its editor id, so a second reload still recognises its saves.
      if (local) return { ...local, by: local.draft.edit?.by ?? crypto.randomUUID() };
    } catch {
      // Private mode or corrupted storage: the server copy is used.
    }
    const server = parseDraft(session.draft) ?? newDraft([]);
    return { draft: server, base: session.version, dirty: false, synced: server, by: crypto.randomUUID() };
  });
  const [draft, setDraft] = useState<Draft>(initial.draft);
  const draftRef = useRef(initial.draft);
  const base = useRef(initial.base);
  const synced = useRef<Draft | null>(initial.synced ?? null);
  const ending = useRef(false); // End is running: autosave stays out of its way
  const merges = useRef(0); // times another device's changes were brought in
  const seq = useRef(0);
  const savedSeq = useRef(initial.dirty ? -1 : 0); // the edit the server is known to have
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ended = useRef(false);
  // This screen was left (another tab): a save still on its way may finish, but must not touch newer work.
  const left = useRef(false);
  const [sync, setSync] = useState<Sync>(initial.dirty ? "device" : "saved");
  const [previous, setPrevious] = useState(initialPrevious);
  const [errors, setErrors] = useState<RowError[]>([]);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // A change that saved (routine updated, alternative added): a confirmation that pulses, then clears.
  const [confirmed, setConfirmed] = useState<string | null>(null);
  useEffect(() => {
    if (!confirmed) return;
    const t = setTimeout(() => setConfirmed(null), 2600);
    return () => clearTimeout(t);
  }, [confirmed]);
  const [pending, start] = useTransition();

  // ───── Live Activity (iPhone app only): the workout on the Lock Screen and in the Dynamic Island ─────
  // Started when the session opens, updated when a set is completed or the current exercise changes (not on
  // every keystroke). The timer is drawn by iOS from the real start time.
  const progress = useMemo(() => workoutProgress(draft, (id) => byId.get(id)?.name ?? "Exercise"), [draft, byId]);
  const { exercise: laExercise, setsDone: laDone, setsTotal: laTotal } = progress;
  // The row to do next: the first empty row after the last one with reps in it (or the first empty row at all).
  // Marked in the list so a glance between sets finds your place.
  const nextRow = useMemo(() => {
    const all = draft.blocks.flatMap((b) => blockRows(b).map((r) => ({ block: b.key, row: r.key, done: (b.values[r.key]?.r ?? "").trim() !== "" })));
    let last = -1;
    all.forEach((r, i) => r.done && (last = i));
    return all.find((r, i) => i > last && !r.done) ?? null;
  }, [draft]);
  // Sent right away (these values change once per set, not per keystroke): a phone locked straight after
  // logging a set suspends the page, so a delayed update would never reach the Lock Screen. Sent again
  // when the app goes to the background, in case one was missed.
  useEffect(() => {
    if (ended.current) return;
    const send = () => {
      if (ended.current) return;
      setCurrentSession({ id: session.id, name: session.dayName, startedAt: Date.parse(session.startedAt), setsDone: laDone, setsTotal: laTotal });
      liveActivitySync({ sessionId: session.id, name: session.dayName, startedAt: Date.parse(session.startedAt), exercise: laExercise, setsDone: laDone, setsTotal: laTotal, lastSetAt: draft.lastSetAt ?? 0 });
    };
    send();
    const onHide = () => document.visibilityState === "hidden" && send();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", send);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", send);
    };
  }, [session.id, session.dayName, session.startedAt, laExercise, laDone, laTotal, draft.lastSetAt]);

  // ───── Recordings made during this workout (optional; never blocks logging) ─────
  const uploads = useUploads();
  const [sessionRecs, setSessionRecs] = useState<Recording[]>([]);
  const [recordingFor, setRecordingFor] = useState<DraftBlock | null>(null);
  useEffect(() => {
    if (!uploads.enabled) return;
    let live = true;
    void listRecordings({ sessionId: session.id }).then((res) => live && res.ok && setSessionRecs(res.data.items));
    const off = uploads.subscribe((e) => {
      if (e.type === "removed") setSessionRecs((all) => all.filter((r) => r.id !== e.id));
      else if (e.type === "updated") setSessionRecs((all) => all.map((r) => (r.id === e.recording.id ? e.recording : r)));
      else if (e.upload.recording?.session_id === session.id) setSessionRecs((all) => [e.upload.recording!, ...all.filter((r) => r.id !== e.upload.recording!.id)]);
    });
    return () => {
      live = false;
      off();
    };
  }, [uploads.enabled, uploads.subscribe, session.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Draft row ref → recordings (saved, or still uploading) attached to it.
  const recRefs = useMemo(() => {
    const m = new Map<string, { ids: string[]; uploading: string[] }>();
    const at = (ref: string) => m.get(ref) ?? m.set(ref, { ids: [], uploading: [] }).get(ref)!;
    for (const r of sessionRecs) if (r.draft_ref) at(r.draft_ref).ids.push(r.id);
    for (const u of uploads.uploads)
      if (u.target.sessionId === session.id && u.target.draftRef && ["checking", "uploading", "verifying"].includes(u.status)) at(u.target.draftRef).uploading.push(u.localId);
    return m;
  }, [sessionRecs, uploads.uploads, session.id]);
  const recordedRows = (block: DraftBlock) => new Set(blockRows(block).filter((r) => recRefs.has(draftRowRef(block.key, r.key))).map((r) => r.key));

  /**
   * Rows (or a whole workout) are going away: never delete their recordings
   * silently. Asks keep-on-the-exercise or delete; false = cancelled.
   */
  const settleRecordings = async (refs: string[] | "all", what: string): Promise<boolean> => {
    const hit = refs === "all" ? [...recRefs.values()] : refs.map((r) => recRefs.get(r)).filter((x): x is { ids: string[]; uploading: string[] } => Boolean(x));
    const ids = [...new Set([...hit.flatMap((h) => h.ids), ...(refs === "all" ? sessionRecs.filter((r) => !r.draft_ref).map((r) => r.id) : [])])];
    const inFlight = hit.flatMap((h) => h.uploading);
    if (!ids.length && !inFlight.length) return true;
    const n = ids.length + inFlight.length;
    const answer = await ask({
      title: `Keep ${n === 1 ? "the recording" : `the ${n} recordings`}?`,
      body: `${what} ${n === 1 ? "has a recording" : `has ${n} recordings`}. Keep ${n === 1 ? "it" : "them"} on the exercise (in My Recordings), or delete ${n === 1 ? "it" : "them"}?`,
      confirm: "Keep recording" + (n === 1 ? "" : "s"),
      alt: "Delete recording" + (n === 1 ? "" : "s"),
    });
    if (!answer) return false;
    if (answer === "alt") {
      for (const localId of inFlight) uploads.cancel(localId);
      for (const id of ids) {
        const res = await deleteRecording(id);
        if (res.ok) uploads.emit({ type: "removed", id });
      }
      setSessionRecs((all) => all.filter((r) => !ids.includes(r.id)));
    } else if (refs !== "all") {
      // Kept: on the exercise now, no longer waiting for that set. (A whole workout's are released when it ends.)
      for (const r of sessionRecs.filter((x) => ids.includes(x.id))) await updateRecording(r.id, { title: r.title ?? "", note: r.note ?? "", setId: null });
      setSessionRecs((all) => all.map((r) => (ids.includes(r.id) ? { ...r, draft_ref: null } : r)));
    }
    return true;
  };

  const store = (d: Draft, dirty: boolean) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ draft: d, base: base.current, dirty, synced: synced.current } satisfies StoredDraft));
    } catch {
      // Storage full or blocked: the server autosave still runs.
    }
  };

  /**
   * Saves the draft. When the server's copy moved on: this screen's own earlier save (its answer never arrived) is
   * simply built upon; another device's changes are merged in first. "merged" = the other device had something new.
   */
  type Pushed = "saved" | "merged" | "failed" | "left";
  const pushing = useRef<Promise<Pushed> | null>(null);
  /** One save at a time: End tapped while an autosave is on its way waits for it instead of racing it. */
  const push = async (): Promise<Pushed> => {
    while (pushing.current) await pushing.current.catch(() => {});
    const run = pushOnce();
    pushing.current = run;
    try {
      return await run;
    } finally {
      pushing.current = null;
    }
  };
  const pushOnce = async (): Promise<Pushed> => {
    const before = merges.current;
    for (let tries = 0; tries < 4; tries++) {
      const mySeq = seq.current;
      const snapshot = draftRef.current;
      const res = await saveDraft(session.id, snapshot, base.current);
      if (ended.current) return "left";
      if (!res.ok) return left.current ? "left" : "failed"; // still on this device; sent when the workout is opened again
      const { version, conflict } = res.data;
      if (!conflict) {
        base.current = version;
        synced.current = snapshot;
        savedSeq.current = mySeq;
        const clean = seq.current === mySeq;
        // After leaving, only while the device's copy is still this screen's; coming back may have added to it.
        if (!left.current || sameEdit(localStorage.getItem(storageKey), draftRef.current)) store(draftRef.current, !clean);
        if (left.current) return "left";
        if (!clean) schedule();
        return merges.current !== before ? "merged" : "saved";
      }
      if (left.current) return "left";
      const theirs = parseDraft(conflict.draft);
      if (theirs && !isOwnSave(theirs, draftRef.current)) {
        const next = mergeDrafts(synced.current, draftRef.current, theirs, "mine");
        if (!sameBlocks(next, draftRef.current)) {
          merges.current++;
          draftRef.current = stampEdit(next, initial.by);
          seq.current++;
          setDraft(draftRef.current);
          loadPrevious(next.blocks.map((b) => b.exerciseId));
        }
      }
      base.current = version;
      synced.current = theirs;
      store(draftRef.current, true);
    }
    return "failed";
  };

  const flush = async () => {
    timer.current = null;
    if (ended.current || ending.current) return;
    setSync("saving");
    const res = await push().catch(() => (left.current ? "left" : "failed") as "left" | "failed"); // offline
    if (res === "left") return;
    if (res === "failed") {
      // It's on this device; try again shortly.
      setSync("device");
      if (!timer.current) timer.current = setTimeout(flush, 5000);
      return;
    }
    if (res === "merged") setSync("merged");
    else setSync(timer.current ? "saving" : "saved");
  };
  const schedule = () => {
    if (ending.current) return; // End saves everything itself, and starts this again if it stops
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 900);
  };

  // A draft recovered from this device is pushed to the server right away.
  useEffect(() => {
    left.current = false;
    if (initial.dirty) schedule();
    return () => {
      left.current = true;
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  /** Every change: state, this device, then (shortly) the server. */
  // A set is done once it has weight and reps (reps alone for bodyweight). The first time a row gets there,
  // the set timer restarts from now; editing a set that was already done doesn't move it.
  const isBodyweight = (id: string) => byId.get(id)?.ranking_method === "max_reps";
  const update = (fn: (d: Draft) => Draft) => {
    let next = fn(draftRef.current);
    const before = doneRows(draftRef.current, isBodyweight);
    if ([...doneRows(next, isBodyweight)].some((k) => !before.has(k))) next = { ...next, lastSetAt: stampNow() };
    next = stampEdit(next, initial.by);
    draftRef.current = next;
    seq.current++;
    setDraft(next);
    store(next, true);
    setSync("saving");
    schedule();
  };
  const updateBlock = (key: string, fn: (b: DraftBlock) => DraftBlock) =>
    update((d) => ({ ...d, blocks: d.blocks.map((b) => (b.key === key ? fn(b) : b)) }));

  const loadPrevious = (ids: string[]) => {
    const missing = ids.filter((id) => !previous[id]);
    if (!missing.length) return;
    void getPrevious(missing, todayLocal()).then((res) => res.ok && setPrevious((p) => ({ ...p, ...res.data })));
  };

  // ───── Exercise list (this session only, unless saved to the routine) ─────
  const addExercise = (e: Exercise) => {
    update((d) => ({ ...d, blocks: [...d.blocks, newBlock(crypto.randomUUID(), e.id, 2, false)] }));
    loadPrevious([e.id]);
    // Say so right away: adding here doesn't change the routine unless it's saved.
    setNotice(routine ? `${e.name} added to this session only.` : null);
  };
  /** A slot: switch to another option (asking first if numbers were entered, with the choice to keep them and do both). */
  const choose = async (block: DraftBlock, id: string) => {
    if (id === block.exerciseId) return;
    const from = byId.get(block.exerciseId)?.name ?? "this exercise";
    const to = byId.get(id)?.name ?? "the other option";
    if (blockHasInput(block)) {
      const answer = await ask({
        title: `Switch to ${to}?`,
        body: `You've entered sets for ${from}. Keep them and do ${to} as well, or clear them and switch.`,
        confirm: `Keep ${from}, add ${to}`,
        alt: `Clear and switch`,
      });
      if (answer === true) return also(block, id);
      if (answer !== "alt") return;
    }
    updateBlock(block.key, (b) => switchOption(b, id));
    loadPrevious([id]);
  };
  /**
   * Saves `e` as a permanent alternative to this block's exercise in the saved routine (a separate action
   * from Swap, which only changes this session). The session itself doesn't change: the block just learns
   * its new options, so it matches the routine. No numbers move between exercises.
   */
  const addAlternativeToRoutine = async (block: DraftBlock, e: Exercise) => {
    if (!routine) return;
    const current = byId.get(block.exerciseId)?.name ?? "this exercise";
    const items = normalizeRoutine(routine.exercises);
    if (items.some((x) => x.exerciseId === e.id)) return setNotice(`${e.name} is already in your ${routine.name} routine.`);
    const idx = items.findIndex((x) => x.exerciseId === block.exerciseId);
    if (idx === -1) return setNotice(`Save ${current} to your routine first, then add alternatives to it.`);
    if (
      !(await ask({
        title: `Add ${e.name} as an alternative?`,
        body: `Future ${routine.name} sessions can do ${current} or ${e.name}. This session and your logged sets don't change.`,
        confirm: "Add to routine",
      }))
    )
      return;
    const group = items[idx].altGroup ?? Math.max(0, ...items.map((x) => x.altGroup ?? 0)) + 1;
    const next = items.map((x, i) => (i === idx ? { ...x, altGroup: group } : x));
    let at = idx;
    while (at + 1 < next.length && next[at + 1].altGroup === group) at++;
    next.splice(at + 1, 0, { exerciseId: e.id, setCount: block.setCount, altGroup: group });
    const res = await saveDay(routine.dayId, routine.name, next.map((r) => ({ exerciseId: r.exerciseId, sets: r.setCount, altGroup: r.altGroup })));
    if (!res.ok) return setNotice(res.error);
    setRoutine({ ...routine, exercises: next });
    // Keep what each option already knew in this session (its set count, left/right), then the new one.
    const known = new Map((block.alts ?? []).map((a) => [a.exerciseId, a]));
    const alts = next
      .filter((x) => x.altGroup === group)
      .map((x) => (x.exerciseId === block.exerciseId ? { exerciseId: x.exerciseId, setCount: block.setCount, unilateral: block.unilateral } : (known.get(x.exerciseId) ?? { exerciseId: x.exerciseId, setCount: x.setCount })));
    update((d) => withSlotOptions(d, block.key, alts));
    setNotice(null);
    setConfirmed(`${e.name} added as an alternative in your ${routine.name} routine.`);
    router.refresh();
  };
  const also = (block: DraftBlock, id: string) => {
    update((d) => {
      const blocks = [...d.blocks];
      const at = blocks.findIndex((b) => b.key === block.key);
      blocks.splice(at + 1, 0, alsoOption(block, id, crypto.randomUUID()));
      return { ...d, blocks };
    });
    loadPrevious([id]);
  };
  const swap = async (block: DraftBlock, e: Exercise) => {
    const old = byId.get(block.exerciseId)?.name ?? "this exercise";
    if (
      blockHasInput(block) &&
      !(await ask({ title: `Swap ${old}?`, body: `The numbers you entered for ${old} in this session will be cleared.`, confirm: `Swap for ${e.name}` }))
    )
      return;
    // In a slot, the swapped-in exercise takes the old one's place among the options.
    updateBlock(block.key, (b) => ({
      ...b,
      exerciseId: e.id,
      values: {},
      unilateral: false,
      ...(b.alts ? { alts: b.alts.map((a) => (a.exerciseId === b.exerciseId ? { exerciseId: e.id, setCount: b.setCount } : a)) } : {}),
    }));
    loadPrevious([e.id]);
  };
  const remove = async (block: DraftBlock) => {
    const name = byId.get(block.exerciseId)?.name ?? "this exercise";
    if (blockHasInput(block) && !(await ask({ title: `Remove ${name}?`, body: "The numbers you entered for it in this session will be cleared.", confirm: "Remove", danger: true })))
      return;
    if (!(await settleRecordings(blockRows(block).map((r) => draftRowRef(block.key, r.key)), name))) return;
    update((d) => ({ ...d, blocks: d.blocks.filter((b) => b.key !== block.key) }));
  };
  const move = (i: number, by: number) =>
    update((d) => {
      const blocks = [...d.blocks];
      const [b] = blocks.splice(i, 1);
      blocks.splice(i + by, 0, b);
      return { ...d, blocks };
    });

  // Arrived from My Exercises with an exercise to add: add it once, then drop the parameter.
  useEffect(() => {
    if (!addExerciseId) return;
    const e = byId.get(addExerciseId);
    queueMicrotask(() => {
      if (e && !draftRef.current.blocks.some((b) => b.exerciseId === e.id)) addExercise(e);
      else if (e) setNotice(`${e.name} is already in this session.`);
    });
    router.replace("/training", { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per arrival
  }, [addExerciseId]);

  const changed = routine ? differsFromRoutine(draft, routine.exercises) : false;
  const saveToRoutine = async () => {
    if (!routine) return;
    if (!(await ask({ title: `Update your ${routine.name} routine?`, body: "Future sessions of this day will start with this session's exercises and set counts. Past sessions don't change.", confirm: "Save to routine" })))
      return;
    const items = draftToRoutine(draftRef.current);
    const res = await saveDay(routine.dayId, routine.name, items.map((r) => ({ exerciseId: r.exerciseId, sets: r.setCount, altGroup: r.altGroup })));
    if (!res.ok) return setNotice(res.error);
    setNotice(null);
    setConfirmed(`${routine.name} updated. Next time starts with these exercises.`);
    setRoutine({ ...routine, exercises: items });
    router.refresh();
  };

  // ───── End / Discard ─────
  const end = () =>
    start(async () => {
      setFinishError(null);
      ending.current = true;
      const saved = await finish().catch(() => false);
      ending.current = false;
      if (!saved && seq.current !== savedSeq.current) schedule(); // stopped: autosave carries on
    });
  /** Everything End does; true = the workout is saved. */
  const finish = async (): Promise<boolean> => {
    // Sets logged on another device since this screen last saved belong in this workout too: bring them in and
    // let them be seen before anything is final. If that can't be checked, ending goes on as it would offline.
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const seen = merges.current;
    const found = await push().catch(() => "failed" as const);
    if (merges.current !== seen) {
      setSync(found === "merged" ? "merged" : "device");
      setNotice("Your other device had changes. They've been added here: check them, then tap End again.");
      window.scrollTo({ top: 0, behavior: "smooth" }); // the message, and the list to check, start at the top
      return false;
    }
    if (found === "saved") setSync("saved");
    const { sets, errors: errs } = draftToSets(draftRef.current, byId, unit);
    setErrors(errs);
    if (errs.length) {
      setFinishError(errs.length === 1 ? "One row needs a fix before saving." : `${errs.length} rows need a fix before saving.`);
      document.querySelector(`[data-row-error="true"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return false;
    }
    if (!sets.length) {
      setFinishError("Nothing to save yet. Enter at least one set, or discard the session.");
      return false;
    }
    // One finish key per session, kept with the draft, so a retry can't save twice.
    let key = draftRef.current.finishKey;
    if (!key) {
      key = crypto.randomUUID();
      const k = key;
      update((d) => ({ ...d, finishKey: k }));
    }
    const exerciseNotes: Record<string, string> = {};
    for (const b of draftRef.current.blocks) if (b.note.trim()) exerciseNotes[b.exerciseId] = [exerciseNotes[b.exerciseId], b.note.trim()].filter(Boolean).join("\n");
    if (timer.current) clearTimeout(timer.current);
    let res: Awaited<ReturnType<typeof finishSession>>;
    try {
      res = await finishSession(session.id, key, todayLocal(), sets, exerciseNotes);
    } catch {
      res = { ok: false, error: "Couldn't reach SBLift. Your session is kept on this device." };
    }
    if (!res.ok) {
      hapticError();
      setFinishError(res.error);
      return false;
    }
    hapticSuccess();
    liveActivityEnd(session.id);
    setCurrentSession(null);
    ended.current = true;
    try {
      localStorage.removeItem(storageKey);
    } catch {}
    router.replace(`/training?saved=${session.id}`); // Back doesn't return to the ended logger
    router.refresh();
    // Now and then the router never finishes this change and the button stays on "Saving…", though the workout is
    // saved. Still here after a few seconds: load the page itself.
    setTimeout(() => !left.current && window.location.replace(`/training?saved=${session.id}`), 4000);
    return true;
  };

  // Ask first, outside the transition: a dialog opened inside a pending transition wouldn't render.
  const discard = async () => {
    if (!(await ask({ title: "Discard this session?", body: "Everything you entered since you pressed Start will be deleted. Your history and routine don't change.", confirm: "Discard session", danger: true })))
      return;
    if (!(await settleRecordings("all", "This workout"))) return;
    start(async () => {
      const res = await discardSession(session.id);
      if (!res.ok) return setFinishError(res.error);
      liveActivityEnd(session.id);
      setCurrentSession(null);
      ended.current = true;
      if (timer.current) clearTimeout(timer.current);
      try {
        localStorage.removeItem(storageKey);
      } catch {}
      router.refresh();
    });
  };

  const errorsFor = (blockKey: string) => new Map(errors.filter((e) => e.blockKey === blockKey).map((e) => [e.rowKey, e.message]));
  const startedAt = new Date(session.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  return (
    <>
      {dialog}
      {/* The day name (up to 30 characters, the DB limit) is the session's only label: it wraps rather than being cut,
          and End / ⋯ move below it if the screen is too narrow (large text zoom) to fit both. */}
      <header className="mb-3 flex flex-wrap items-start justify-between gap-x-3 gap-y-1 pt-2" data-testid="active-session">
        <div className="min-w-[10rem] flex-1">
          <h1 className="line-clamp-2 text-[24px] font-bold leading-tight tracking-[-0.02em] comm:text-[28px]">{session.dayName}</h1>
          <p className="text-[13px] text-fg-2">
            <span aria-hidden className="mr-1.5 inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-success align-middle" />
            <span className="font-semibold tabular text-fg" data-testid="session-progress">
              {progress.setsDone} of {progress.setsTotal} sets
            </span>{" "}
            <span className="comm:hidden">· started <span className="whitespace-nowrap">{startedAt}</span></span> ·{" "}
            <span data-testid="sync-status">
              {sync === "saved" ? "Saved" : sync === "saving" ? "Saving…" : sync === "device" ? "Saved on this device" : "Saved, with changes from your other device"}
            </span>
          </p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button onClick={end} disabled={pending} className="px-5">
            {pending ? "Saving…" : finishError ? "Retry End" : "End"}
          </Button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger aria-label="Session options" className="flex h-11 w-11 items-center justify-center rounded-full text-fg-2 hover:bg-white/[0.07] hover:text-fg">
              <MoreHorizontal size={19} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content align="end" sideOffset={6} className={menuContent}>
                {routine ? (
                  <>
                    <DropdownMenu.Item className={menuItem} disabled={!changed} onSelect={() => void saveToRoutine()}>
                      Save exercise changes to routine
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator className={menuSeparator} />
                  </>
                ) : null}
                <DropdownMenu.Item className={menuDanger} onSelect={() => void discard()}>
                  Discard session
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </header>
      {/* The words above say the same thing. */}
      <div aria-hidden className="mb-4 hidden h-3 overflow-hidden rounded-full bg-[var(--track)] shadow-[var(--inset-shadow)] comm:block" data-testid="sets-bar">
        <span className="block h-full rounded-full bg-[linear-gradient(180deg,#4fa3d0,#1d7099)] transition-[width] duration-300" style={{ width: `${progress.setsTotal ? (progress.setsDone / progress.setsTotal) * 100 : 0}%` }} />
      </div>
      {notice ? <p className="mb-2 px-1 text-[13px] text-fg-2" role="status">{notice}</p> : null}
      {confirmed ? (
        <p key={confirmed} className="pulse-ok glass-flat mb-3 flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] font-medium" role="status" data-testid="session-confirmed">
          <Check size={15} className="shrink-0 text-success" aria-hidden />
          {confirmed}
        </p>
      ) : null}
      {draft.lastSetAt && !seenTips.includes(SET_TIMER_TIP) ? <SetTimerIntro rest={restSeconds != null} /> : null}
      {/* Changed the exercises? Saving them for next time is one tap, right here at the top, not hidden in a menu. */}
      {routine && changed ? (
        <div className="glass-flat mb-3 flex items-center gap-3 rounded-[14px] px-3.5 py-2.5" data-testid="routine-changes">
          <p className="min-w-0 flex-1 text-[13px] text-fg-2">Changes are for this session only. Save them to keep them in {routine.name}.</p>
          <Button size="sm" onClick={() => void saveToRoutine()}>
            Save to routine
          </Button>
        </div>
      ) : null}

      <div className="space-y-3">
        {draft.blocks.map((block, i) => {
          const exercise = byId.get(block.exerciseId);
          if (!exercise) return null;
          return (
            <SessionBlock
              key={block.key}
              block={block}
              exercise={exercise}
              unit={unit}
              previous={previous[block.exerciseId]}
              routineNote={initialNotes[block.exerciseId] ?? ""}
              errors={errorsFor(block.key)}
              first={i === 0}
              last={i === draft.blocks.length - 1}
              nextRowKey={nextRow?.block === block.key ? nextRow.row : null}
              catalog={catalog}
              recentIds={recentIds}
              favoriteIds={favoriteIds}
              ask={ask}
              onChange={(fn) => updateBlock(block.key, fn)}
              onSwap={(e) => void swap(block, e)}
              // Options show on the slot's first block only; an extra option done as well is its own block.
              options={
                draft.blocks.findIndex((b) => b.slot != null && b.slot === block.slot) === i
                  ? (block.alts ?? []).map((a) => ({ id: a.exerciseId, name: byId.get(a.exerciseId)?.name ?? "" }))
                  : []
              }
              inSession={draft.blocks.filter((b) => b.slot != null && b.slot === block.slot).map((b) => b.exerciseId)}
              onChoose={(id) => void choose(block, id)}
              onAlso={(id) => also(block, id)}
              onAddAlternative={routine ? (e) => void addAlternativeToRoutine(block, e) : undefined}
              onRemove={() => void remove(block)}
              onMove={(by) => move(i, by)}
              recordedRows={uploads.enabled ? recordedRows(block) : undefined}
              onAddRecording={uploads.enabled ? () => setRecordingFor(block) : undefined}
              settleRecordings={settleRecordings}
            />
          );
        })}
      </div>

      {recordingFor && byId.get(recordingFor.exerciseId) ? (
        <AddRecordingDialog
          open
          onOpenChange={(o) => (o ? null : setRecordingFor(null))}
          exercise={{ id: recordingFor.exerciseId, name: byId.get(recordingFor.exerciseId)!.name }}
          sessionId={session.id}
          options={blockRows(recordingFor).map((r): TargetOption => {
            const v = recordingFor.values[r.key];
            const typed = rowHasInput(v) ? ` · ${v!.w ? `${v!.w} × ` : ""}${v!.r || "–"}${v!.rir ? ` · RIR ${v!.rir}` : ""}` : "";
            const name = `Set ${r.n}${r.side ? ` ${r.side === "left" ? "L" : "R"}` : ""}`;
            return { key: r.key, label: `${name}${typed}`, target: { sessionId: session.id, draftRef: draftRowRef(recordingFor.key, r.key), label: name } };
          })}
        />
      ) : null}

      <ExercisePicker
        catalog={catalog}
        value={null}
        onSelect={addExercise}
        recentIds={recentIds}
        favoriteIds={favoriteIds}
        onToggleFavorite={toggleFavorite}
        title="Add an exercise"
        inDayIds={draft.blocks.map((b) => b.exerciseId)}
        trigger={
          <button type="button" className="glass-flat mt-3 flex w-full items-center justify-center gap-1.5 rounded-[14px] py-3 text-sm font-semibold text-fg-2 hover:text-fg">
            <Plus size={16} aria-hidden /> Add exercise
          </button>
        }
      />
      <Link href="/training/exercises" className="tap mt-1 block py-2 text-center text-[13px] text-fg-2 underline-offset-4 hover:text-fg hover:underline">
        My exercises
      </Link>


      <div className="mt-4 space-y-2">
        {finishError ? (
          <p className="px-1 text-[14px] text-danger" role="alert">
            {finishError}
          </p>
        ) : null}
        <Button size="lg" block onClick={end} disabled={pending}>
          {pending ? "Saving…" : finishError ? "Retry: end and save session" : "End and save session"}
        </Button>
        <p className="px-1 text-[13px] text-fg-3">Leave anytime; this session stays here until you end or discard it. Training stays private.</p>
      </div>
      {draft.lastSetAt ? (
        <>
          {/* Room under the last button so the floating timer never covers it. */}
          <div aria-hidden className="h-14 comm:h-20" />
          <SetTimer since={draft.lastSetAt} rest={restSeconds} />
        </>
      ) : null}
    </>
  );
}

// ───── Set timer: time since the last set got its weight and reps ─────

const SET_TIMER_TIP = "intro:set-timer";
let setTimerTipSeen = false; // dismissed on this page load (the server list is the lasting record)

function elapsed(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** The one-time explainer, in the page (above the exercises) so it never covers a set or a button. */
function SetTimerIntro({ rest }: { rest: boolean }) {
  const [show, setShow] = useState(() => !setTimerTipSeen);
  if (!show) return null;
  return (
    <div className="glass-flat mb-3 flex items-start gap-3 rounded-[14px] px-3.5 py-3 animate-rise" role="note" data-testid="set-timer-intro">
      <Timer size={18} aria-hidden className="mt-0.5 shrink-0 text-accent" />
      <p className="min-w-0 flex-1 text-[13px] text-fg-2">
        <span className="font-semibold text-fg">{rest ? "The timer at the bottom counts down your rest." : "The timer at the bottom is time since your last set."}</span> It restarts each time a set has its weight and reps.
      </p>
      <button
        type="button"
        onClick={() => {
          setTimerTipSeen = true;
          setShow(false);
          void dismissTip(SET_TIMER_TIP);
        }}
        className="h-9 shrink-0 rounded-full bg-accent-fill px-3.5 text-[13px] font-semibold text-accent-ink"
      >
        Got it
      </button>
    </div>
  );
}

function SetTimer({ since, rest }: { since: number; rest: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  // Rest timer (optional): −15 / +15 / Skip adjust only this rest; a new set starts a fresh one.
  const [adjust, setAdjust] = useState<{ since: number; ms: number; skipped: boolean }>({ since, ms: 0, skipped: false });
  const own = adjust.since === since ? adjust : { since, ms: 0, skipped: false };
  const endsAt = rest ? since + rest * 1000 + own.ms : null;
  const left = endsAt != null && !own.skipped ? endsAt - now : -Infinity;
  const resting = left > 0;
  // One buzz when the rest runs out, only if it ran out just now (not on reopening the app long after).
  const buzzed = useRef<number | null>(null);
  const justDone = endsAt != null && !own.skipped && left <= 0 && left > -4000;
  useEffect(() => {
    if (justDone && buzzed.current !== since) {
      buzzed.current = since;
      hapticSuccess();
    }
  }, [justDone, since]);
  const bump = (ms: number) => {
    hapticTap();
    setAdjust({ since, ms: own.ms + ms, skipped: false });
  };

  const shell = "pointer-events-auto flex h-11 items-center rounded-full border border-white/10 bg-menu/95 text-[15px] font-semibold tabular text-fg shadow-lg backdrop-blur-xl";
  // How much of this rest is left (Community on draws it as a bar).
  const share = rest ? Math.min(1, Math.max(0, left / (rest * 1000 + own.ms))) : 0;
  return (
    // Floats above the tab bar, centred, out of the way of the set fields. Hidden while typing (the tab bar rule hides it too).
    <div className="set-timer pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav-height)+14px+var(--safe-bottom))] z-30 flex justify-center px-4 md:bottom-6">
      {resting ? (
        <div className={cn(shell, "timer-bar gap-0.5 px-1 comm:h-14 comm:w-full comm:max-w-[568px] comm:rounded-[20px] comm:px-2.5")} data-testid="rest-timer" role="timer" aria-label={`Rest: ${elapsed(left + 999)} left`}>
          <button type="button" onClick={() => bump(-15000)} className="h-9 rounded-full px-2.5 text-[13px] font-semibold text-fg-2 hover:bg-white/[0.07]" aria-label="15 seconds less rest">
            −15
          </button>
          <span className="flex min-w-[5.5rem] items-center justify-center gap-1.5">
            <Timer size={15} aria-hidden className="text-accent" />
            <span className="text-[12px] font-medium text-fg-3">Rest</span>
            {elapsed(left + 999)}
          </span>
          <span aria-hidden className="mx-1.5 hidden h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-black/45 comm:block">
            <span className="block h-full rounded-full bg-[#9bd8f9] transition-[width] duration-250 ease-linear" style={{ width: `${share * 100}%` }} />
          </span>
          <button type="button" onClick={() => bump(15000)} className="h-9 rounded-full px-2.5 text-[13px] font-semibold text-fg-2 hover:bg-white/[0.07]" aria-label="15 seconds more rest">
            +15
          </button>
          <button
            type="button"
            onClick={() => {
              buzzed.current = since;
              setAdjust({ since, ms: own.ms, skipped: true });
            }}
            className="h-9 rounded-full bg-accent-fill px-3 text-[13px] font-semibold text-accent-ink"
          >
            Skip
          </button>
        </div>
      ) : justDone ? (
        <p className={cn(shell, "pop-in gap-1.5 bg-accent-fill pl-3 pr-3.5 text-accent-ink")} data-testid="rest-done" role="status">
          <Timer size={15} aria-hidden />
          Rest’s up — next set
        </p>
      ) : (
        <p className={cn(shell, "timer-bar gap-1.5 pl-3 pr-3.5")} data-testid="set-timer" aria-label={`${elapsed(now - since)} since your last set`}>
          <Timer size={15} aria-hidden className="text-accent" />
          {elapsed(now - since)}
          <span className="text-[12px] font-medium text-fg-3">since last set</span>
        </p>
      )}
    </div>
  );
}

// ───── One exercise ─────

function SessionBlock({
  block,
  exercise,
  unit,
  previous,
  routineNote,
  errors,
  first,
  last,
  nextRowKey,
  catalog,
  recentIds,
  favoriteIds,
  ask,
  onChange,
  onSwap,
  onRemove,
  onMove,
  options,
  inSession,
  onChoose,
  onAlso,
  onAddAlternative,
  recordedRows,
  onAddRecording,
  settleRecordings,
}: {
  block: DraftBlock;
  exercise: Exercise;
  unit: WeightUnit;
  previous: Previous | undefined;
  routineNote: string;
  errors: Map<string, string>;
  first: boolean;
  nextRowKey: string | null;
  last: boolean;
  catalog: Exercise[];
  recentIds: string[];
  favoriteIds: string[];
  ask: ReturnType<typeof useConfirm>[1];
  onChange: (fn: (b: DraftBlock) => DraftBlock) => void;
  onSwap: (e: Exercise) => void;
  onRemove: () => void;
  onMove: (by: number) => void;
  /** A slot's options (empty for an ordinary exercise). */
  options: { id: string; name: string }[];
  /** Options of this slot already in the session. */
  inSession: string[];
  onChoose: (id: string) => void;
  onAlso: (id: string) => void;
  /** Saves a suggestion as a permanent alternative in the routine (absent in a quick session). */
  onAddAlternative?: (e: Exercise) => void;
  /** Rows with a recording attached (absent when recordings are off). */
  recordedRows?: Set<string>;
  onAddRecording?: () => void;
  settleRecordings: (refs: string[], what: string) => Promise<boolean>;
}) {
  const [swapOpen, setSwapOpen] = useState(false);
  const [altOpen, setAltOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [routine, setRoutine] = useState(routineNote);
  const [routineSaved, setRoutineSaved] = useState<string | null>(null);
  const [, start] = useTransition();
  const bodyweight = exercise.ranking_method === "max_reps";
  const added = exercise.ranking_method === "added_load_e1rm";
  // RIR (two digits at most) gives way first on narrow screens, so weight and reps keep their room. In a very
  // narrow card (large text zoom), the set number moves above its row and the grid is just weight · reps · RIR.
  const grid = block.unilateral
    ? "grid-cols-[28px_minmax(0,1fr)_minmax(0,1fr)_clamp(2.25rem,13vw,3.25rem)] @max-3xs:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem]"
    : "grid-cols-[20px_minmax(0,1fr)_minmax(0,1fr)_clamp(2.25rem,13vw,3.25rem)] @max-3xs:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem]";
  const rows = blockRows(block);
  const hasNotes = Boolean(routine.trim());
  // Your best counted set, shown once per exercise (per side in left/right mode).
  const bests = block.unilateral
    ? (["left", "right"] as const).map((sd) => [sd === "left" ? "L" : "R", previous?.best?.[sd]] as const).filter(([, b]) => b)
    : previous?.best?.both
      ? ([["", previous.best.both]] as const)
      : [];

  const setValue = (key: string, field: "w" | "r" | "rir", value: string) =>
    onChange((b) => ({ ...b, values: { ...b.values, [key]: { ...(b.values[key] ?? EMPTY_ROW), [field]: value } } }));

  // Set types: a set's type lives on its row (both rows in left/right mode). Warm-ups are "W"; other sets are
  // numbered among themselves, and each pairs with the same kind of set last time.
  const setType = (n: number, type: SetType) =>
    onChange((b) => {
      const values = { ...b.values };
      for (const r of blockRows(b).filter((x) => x.n === n)) {
        const { t: _old, ...rest } = values[r.key] ?? EMPTY_ROW;
        void _old;
        values[r.key] = type === "normal" ? rest : { ...rest, t: type };
      }
      return { ...b, values };
    });
  const rowInfo = new Map<string, { label: string; name: string; type: SetType; prev: TrainingSet | null }>();
  for (const side of block.unilateral ? (["left", "right"] as const) : [null]) {
    const sideRows = rows.filter((r) => r.side === side);
    const types = sideRows.map((r) => (block.values[r.key]?.t ?? "normal") as SetType);
    const labels = setLabels(types);
    const prev = pairWithPrevious(types, previous?.[side ?? "both"] ?? []);
    let warm = 0;
    sideRows.forEach((r, i) =>
      rowInfo.set(r.key, { label: labels[i], name: isWarmup(types[i]) ? `Warm-up ${++warm}` : `Set ${labels[i]}`, type: types[i], prev: prev[i] }),
    );
  }

  const toggleSides = async () => {
    const next = !block.unilateral;
    const hiding = rows.filter((r) => rowHasInput(block.values[r.key])).length;
    if (
      hiding &&
      !(await ask({
        title: next ? "Switch to left/right?" : "Switch to both sides?",
        body: `${hiding === 1 ? "One row" : `${hiding} rows`} you entered will be hidden and not saved. Switch back to see them again.`,
        confirm: "Switch",
      }))
    )
      return;
    onChange((b) => ({ ...b, unilateral: next }));
    start(async () => void (await setUnilateral(exercise.id, next)));
  };

  const removeSet = async () => {
    if (block.setCount <= 1) return;
    const lastRows = rows.filter((r) => r.n === block.setCount);
    if (lastRows.some((r) => rowHasInput(block.values[r.key])) && !(await ask({ title: `Clear set ${block.setCount}?`, body: "The numbers you entered for it will be removed.", confirm: "Remove set" })))
      return;
    if (!(await settleRecordings(lastRows.map((r) => draftRowRef(block.key, r.key)), `Set ${block.setCount}`))) return;
    onChange((b) => {
      const values = { ...b.values };
      for (const r of lastRows) delete values[r.key];
      return { ...b, setCount: b.setCount - 1, values };
    });
  };

  const saveRoutineNote = () =>
    start(async () => {
      if (routine.trim() === routineNote.trim()) return;
      const res = await setExerciseNote(exercise.id, routine);
      setRoutineSaved(res.ok ? "Saved for future sessions" : res.error);
    });

  return (
    <section className="@container glass-flat relative overflow-hidden rounded-[18px]" aria-labelledby={`ex-${block.key}`} data-exercise={exercise.slug}>
      {/* The name is how you know which exercise this is: full name on up to two lines, never cut to "Behin…".
          If the controls don't fit beside it (very narrow or zoomed), they move to their own line. */}
      <div className="flex flex-wrap items-start gap-x-2 pl-3.5 pr-1.5 pt-1 pb-0.5">
        <Link
          id={`ex-${block.key}`}
          href={`/training/exercise/${exercise.slug}`}
          title="View history"
          className="line-clamp-2 min-w-[9rem] flex-1 break-words pt-2.5 font-semibold leading-snug hover:underline underline-offset-4"
        >
          {exercise.name}
          <ChevronRight size={14} className="ml-0.5 inline align-[-2px] text-fg-3" aria-hidden />
        </Link>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {exercise.supports_unilateral ? (
            <button
              type="button"
              onClick={() => void toggleSides()}
              aria-pressed={block.unilateral}
              aria-label={`Log ${exercise.name} left and right separately`}
              className="group flex h-11 items-center px-1"
            >
              {/* The pill stays small; the button around it is a full 44px target. */}
              <span className={cn("flex h-7 items-center rounded-full border px-2.5 text-xs font-semibold", block.unilateral ? "pearl border-transparent" : "border-white/15 text-fg-2 group-hover:text-fg")}>L/R</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setNotesOpen((o) => !o)}
            aria-expanded={notesOpen}
            aria-label={`Notes for ${exercise.name}${hasNotes ? " (has notes)" : ""}`}
            className="relative flex h-11 w-11 items-center justify-center rounded-full text-fg-2 hover:text-fg"
          >
            <StickyNote size={16} aria-hidden />
            {hasNotes ? <span aria-hidden className="absolute right-3 top-3 h-1.5 w-1.5 rounded-full bg-accent" /> : null}
          </button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger aria-label={`Options for ${exercise.name}`} className="flex h-11 w-11 items-center justify-center rounded-full text-fg-2 hover:bg-white/[0.07] hover:text-fg">
              <MoreHorizontal size={18} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content align="end" sideOffset={6} className={menuContent}>
                <DropdownMenu.Item className={menuItem} onSelect={() => setSwapOpen(true)}>
                  Swap exercise
                </DropdownMenu.Item>
                {options
                  .filter((o) => !inSession.includes(o.id))
                  .map((o) => (
                    <DropdownMenu.Item key={o.id} className={menuItem} onSelect={() => onAlso(o.id)}>
                      Also do {o.name}
                    </DropdownMenu.Item>
                  ))}
                {onAddAlternative ? (
                  <DropdownMenu.Item className={menuItem} onSelect={() => setAltOpen(true)}>
                    Add alternative to routine…
                  </DropdownMenu.Item>
                ) : null}
                <DropdownMenu.Separator className={menuSeparator} />
                {onAddRecording ? (
                  <DropdownMenu.Item className={menuItem} onSelect={onAddRecording}>
                    Add recording…
                  </DropdownMenu.Item>
                ) : null}
                <DropdownMenu.Item asChild className={menuItem}>
                  <Link href={`/training/exercise/${exercise.slug}`}>View history</Link>
                </DropdownMenu.Item>
                <DropdownMenu.Separator className={menuSeparator} />
                <DropdownMenu.Item className={menuItem} disabled={first} onSelect={() => onMove(-1)}>
                  Move up
                </DropdownMenu.Item>
                <DropdownMenu.Item className={menuItem} disabled={last} onSelect={() => onMove(1)}>
                  Move down
                </DropdownMenu.Item>
                <DropdownMenu.Item className={menuDanger} onSelect={onRemove}>
                  Remove from session
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </span>
      </div>
      {options.length > 1 ? (
        <div role="radiogroup" aria-label="Choose one" className="flex flex-wrap items-center gap-1.5 px-3.5 pb-1.5">
          <Split size={12} className="text-fg-3" aria-hidden />
          {options.map((o) => {
            const on = o.id === exercise.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!on && inSession.includes(o.id)}
                onClick={() => onChoose(o.id)}
                className={cn("tap h-7 max-w-full truncate rounded-full border px-2.5 text-xs font-medium", on ? "pearl border-transparent" : "border-white/15 text-fg-2 hover:text-fg")}
              >
                {o.name}
              </button>
            );
          })}
        </div>
      ) : null}
      {bests.length || previous?.date ? (
        <p className="px-3.5 pb-1 text-[12px] text-fg-2">
          {bests.length ? (
            <span data-testid="best">
              Best{" "}
              {bests.map(([tag, b], i) => (
                <span key={tag || "both"} className="tabular">
                  {i ? " · " : ""}
                  {tag ? `${tag} ` : ""}
                  <span className="whitespace-nowrap font-semibold text-accent">
                    {formatSet(b!, exercise.ranking_method, unit, { withUnit: true, convention: exercise.weight_convention })}
                  </span>
                </span>
              ))}
            </span>
          ) : null}
          {previous?.date ? (
            <span className="text-fg-3">
              {bests.length ? " · " : ""}
              <span className="whitespace-nowrap">Last {shortDay(previous.date)}</span>
            </span>
          ) : null}
        </p>
      ) : null}
      <ExercisePicker
        catalog={catalog}
        value={exercise}
        onSelect={onSwap}
        recentIds={recentIds}
        favoriteIds={favoriteIds}
        onToggleFavorite={toggleFavorite}
        trigger={null}
        open={swapOpen}
        onOpenChange={setSwapOpen}
        label={`Swap ${exercise.name} for`}
        title={`Replace ${exercise.name}`}
        currentId={exercise.id}
        similarTo={exercise}
      />
      {onAddAlternative ? (
        <ExercisePicker
          catalog={catalog}
          value={null}
          onSelect={onAddAlternative}
          recentIds={recentIds}
          favoriteIds={favoriteIds}
          onToggleFavorite={toggleFavorite}
          trigger={null}
          open={altOpen}
          onOpenChange={setAltOpen}
          title={`Alternative to ${exercise.name} in your routine`}
          currentId={exercise.id}
          similarTo={exercise}
        />
      ) : null}

      {notesOpen ? (
        <div className="space-y-2 border-y border-white/[0.06] px-3.5 py-2.5" data-testid="exercise-notes">
          <label className="block">
            <span className="text-[12px] font-medium text-fg-2">Note · shown every session</span>
            <textarea
              value={routine}
              maxLength={500}
              rows={2}
              onChange={(e) => {
                setRoutine(e.target.value);
                setRoutineSaved(null);
              }}
              onBlur={saveRoutineNote}
              placeholder="Seat height, grip, cues…"
              className="mt-1 w-full resize-none rounded-[10px] border border-white/10 bg-white/[0.05] px-2.5 py-2 text-base outline-none focus:border-white/40"
            />
            {routineSaved ? <span className="text-[12px] text-fg-3">{routineSaved}</span> : null}
          </label>
        </div>
      ) : null}

      <div className={cn("grid items-center gap-x-1.5 px-2.5 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-fg-3", grid)} aria-hidden>
        <span className="text-center @max-3xs:hidden">Set</span>
        <span className="text-center">{bodyweight ? "" : added ? `+${unit}` : unit}</span>
        <span className="text-center">Reps</span>
        <span className="text-center normal-case">RIR</span>
      </div>
      <ol>
        {rows.map((r, idx) => (
          <SessionRow
            key={r.key}
            exercise={exercise}
            label={rowInfo.get(r.key)!.label}
            name={rowInfo.get(r.key)!.name}
            setType={rowInfo.get(r.key)!.type}
            onSetType={(t) => setType(r.n, t)}
            side={r.side}
            grid={grid}
            unit={unit}
            values={block.values[r.key] ?? EMPTY_ROW}
            previous={rowInfo.get(r.key)!.prev}
            error={errors.get(r.key) ?? null}
            focusKey={`${block.key}-${r.key}`}
            nextFocusKey={rows[idx + 1] ? `${block.key}-${rows[idx + 1].key}` : null}
            onValue={(field, value) => setValue(r.key, field, value)}
            recorded={recordedRows?.has(r.key) ?? false}
            next={nextRowKey === r.key}
          />
        ))}
      </ol>
      <div className="flex items-center justify-end gap-2 px-2 pb-1">
        <button
          type="button"
          onClick={() => void removeSet()}
          disabled={block.setCount <= 1}
          aria-label="Remove last set"
          className="inline-flex h-11 items-center gap-1 px-3 text-sm text-fg-2 hover:text-fg disabled:opacity-30"
        >
          <Minus size={15} aria-hidden /> Set
        </button>
        <button
          type="button"
          onClick={() => {
            hapticTap();
            onChange((b) => ({ ...b, setCount: Math.min(30, b.setCount + 1) }));
          }}
          aria-label="Add a set"
          className="inline-flex h-11 items-center gap-1 px-3 text-sm text-fg-2 hover:text-fg"
        >
          <Plus size={15} aria-hidden /> Set
        </button>
      </div>
    </section>
  );
}

// ───── Set type: tap a set's number to mark it a warm-up, drop set or to-failure set ─────

function SetTypeMenu({ type, name, onChange, disabled, children }: { type: SetType; name: string; onChange: (t: SetType) => void; disabled: boolean; children: React.ReactNode }) {
  if (disabled) return <>{children}</>;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="-my-1 flex min-h-11 items-center justify-center rounded-[10px] outline-none hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-accent @max-3xs:hidden"
        aria-label={`${name}: ${SET_TYPE_NAME[type]}. Change set type`}
        data-testid="set-type"
      >
        {children}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={4} className={menuContent}>
          <DropdownMenu.RadioGroup value={type} onValueChange={(v) => { hapticTap(); onChange(v as SetType); }}>
            {SET_TYPES.map((t) => (
              <DropdownMenu.RadioItem key={t} value={t} className={cn(menuItem, "justify-between gap-6")}>
                {SET_TYPE_NAME[t]}
                <DropdownMenu.ItemIndicator>
                  <Check size={16} aria-hidden className="text-accent" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className={menuSeparator} />
          <p className="px-3 pb-2 pt-1 text-[12px] text-fg-3 max-w-60">Warm-ups don’t count toward records, boards or weekly volume.</p>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// ───── One set row: previous · weight · reps · RIR ─────

const input =
  "inset-field h-11 w-full min-w-0 rounded-[10px] comm:rounded-[13px] border border-white/10 bg-white/[0.05] px-1 text-center text-[17px] font-semibold tabular outline-none placeholder:font-normal placeholder:text-fg-3 focus:border-white/40 focus:bg-white/[0.08] aria-[invalid=true]:border-danger/70";
// An empty field is drawn hollow (dashed, no fill) so last time's grey numbers never read as a logged set.
const hollow = "border-dashed border-white/20 bg-transparent";

function SessionRow({
  exercise,
  label: shown,
  name,
  setType,
  onSetType,
  side,
  grid,
  unit,
  values,
  previous,
  error,
  focusKey,
  nextFocusKey,
  onValue,
  recorded = false,
  next = false,
}: {
  exercise: Exercise;
  /** What the set is called on screen: "W" for a warm-up, else its number among the working sets. */
  label: string;
  /** For screen readers and field labels: "Set 2", "Warm-up 1". */
  name: string;
  setType: SetType;
  onSetType: (type: SetType) => void;
  side: Side | null;
  grid: string;
  unit: WeightUnit;
  values: RowValues;
  previous: TrainingSet | null;
  error: string | null;
  focusKey: string;
  nextFocusKey: string | null;
  onValue: (field: "w" | "r" | "rir", value: string) => void;
  /** A recording is attached to this row (a small camera mark; no thumbnails in the logger). */
  recorded?: boolean;
  /** The row to do next in the session: tinted so it can be found at a glance. */
  next?: boolean;
}) {
  const bodyweight = exercise.ranking_method === "max_reps";
  const prevWeight = previous ? setWeight(previous, unit) : null;
  const label = `${name}${side ? ` ${side}` : ""}`;
  // Done = weight and reps in (reps alone for bodyweight): the set number turns into a filled badge.
  const done = Boolean(values.r.trim() && (bodyweight || values.w.trim()));
  // Went up since the same set last time: "+10 lb" / "+1 rep" under the row.
  const change = done && !isWarmup(setType)
    ? setImprovement(bodyweight, previous ? { weight: prevWeight, reps: previous.reps } : null, { weight: values.w.trim() ? Number(values.w) : null, reps: Number(values.r) })
    : null;
  const focus = (key: string | null) => key && document.querySelector<HTMLInputElement>(`[data-focus="${key}"]`)?.focus();
  return (
    <li
      className={cn("px-2.5 py-1", side === "left" && "pb-0", next && "bg-accent/[0.07]")}
      data-side={side ?? undefined}
      data-row-error={error ? "true" : undefined}
      data-next={next ? "true" : undefined}
      aria-current={next ? "step" : undefined}
    >
      {/* Very narrow card only: the set label sits above the row instead of in its own column. */}
      <span className="hidden px-0.5 pb-0.5 text-[11px] font-semibold text-fg-3 @max-3xs:block" aria-hidden>
        {name}
        {side ? ` · ${side === "left" ? "L" : "R"}` : ""}
      </span>
      <div className={cn("grid items-center gap-x-1.5 @max-3xs:gap-x-1", grid)}>
        <SetTypeMenu type={setType} name={label} onChange={onSetType} disabled={side === "right"}>
          <span className={cn("flex flex-col items-center text-center text-sm font-semibold tabular @max-3xs:hidden", next ? "text-accent" : "text-fg-2")}>
            {done ? (
              <span
                key="done"
                className={cn(
                  "set-done inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12px] font-bold",
                  isWarmup(setType) ? "bg-fg-3 text-bg" : "bg-success text-on-success",
                )}
                aria-label={`${label} done`}
                data-testid="set-done"
              >
                {side === "right" ? "R" : side === "left" ? `${shown}L` : shown}
              </span>
            ) : (
              <span className={cn(isWarmup(setType) && "text-warning")}>
                {side === "right" ? "" : shown}
                {side ? <span className="ml-0.5 text-[11px] font-medium text-fg-3">{side === "left" ? "L" : "R"}</span> : null}
              </span>
            )}
            {setType === "drop" || setType === "failure" ? (
              <span className="text-[9px] font-bold uppercase leading-none text-accent" aria-hidden>
                {setType === "drop" ? "Drop" : "Fail"}
              </span>
            ) : null}
            {recorded ? <Video size={10} aria-label={`${label} has a recording`} className="mx-auto block text-fg-3" data-testid="row-recorded" /> : null}
          </span>
        </SetTypeMenu>
        {bodyweight ? (
          <span className="text-center text-sm text-fg-3">BW</span>
        ) : (
          <input
            data-focus={focusKey}
            inputMode="decimal"
            enterKeyHint="next"
            autoComplete="off"
            aria-label={`${label} weight (${unit})`}
            placeholder={prevWeight != null ? formatNumber(prevWeight) : ""}
            value={values.w}
            onChange={(e) => onValue("w", e.target.value.replace(",", ".").replace(/[^0-9.]/g, "").slice(0, 7))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                document.querySelector<HTMLInputElement>(`[data-reps="${focusKey}"]`)?.focus();
              }
            }}
            aria-invalid={Boolean(error) && !values.w}
            className={cn(input, !values.w && hollow)}
          />
        )}
        <div className="relative min-w-0">
          <input
            data-reps={focusKey}
            data-focus={bodyweight ? focusKey : undefined}
            inputMode="numeric"
            enterKeyHint="next"
            autoComplete="off"
            aria-label={`${label} reps`}
            placeholder={previous ? String(previous.reps) : ""}
            value={values.r}
            onChange={(e) => onValue("r", e.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                focus(nextFocusKey);
              }
            }}
            aria-invalid={Boolean(error) && !values.r}
            className={cn(input, !values.r && hollow)}
          />
        </div>
        {/* RIR: optional and secondary. Blank means "not recorded", which is not 0, so the hint is a dash, not a 0. */}
        <input
          inputMode="numeric"
          enterKeyHint="next"
          autoComplete="off"
          aria-label={`${label} RIR (optional)`}
          placeholder="–"
          value={values.rir}
          onChange={(e) => onValue("rir", e.target.value.replace(/[^0-9]/g, "").slice(0, 2))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              focus(nextFocusKey);
            }
          }}
          className={cn(input, "text-base font-medium text-fg-2", !values.rir && hollow)}
        />
      </div>
      {change ? <ChangeTag change={change} unit={unit} className="pop-in pb-1 pl-8 pt-0.5 @max-3xs:pl-0.5" /> : null}
      {error ? <p className="pb-1 pl-7 text-[13px] text-danger">{error}</p> : null}
    </li>
  );
}
