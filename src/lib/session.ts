import type { Exercise, WeightUnit } from "./types";
import type { SetType, Side } from "./training";

/**
 * A training session's draft: everything typed since Start. It lives in the
 * session row on the server (autosaved) and in localStorage on the device, so
 * nothing depends on React memory. Values are kept as typed (strings).
 */
export type RowValues = {
  w: string;
  r: string;
  rir: string;
  /** Warm-up / drop set / to failure; absent = a normal set. In left/right mode both rows of a set carry it. */
  t?: Exclude<SetType, "normal">;
};
const ROW_TYPES = new Set(["warmup", "drop", "failure"]);

export type DraftBlock = {
  /** Stable within the session (a routine exercise id, or a fresh id for added ones). */
  key: string;
  exerciseId: string;
  unilateral: boolean;
  setCount: number;
  /** Row key ("1", "2", … or "1L", "1R", …) → values. */
  values: Record<string, RowValues>;
  /** A note for this session only (routine notes are saved separately). */
  note: string;
  /**
   * Alternative slot: the routine's options for this place in the day ("do one
   * of these"), in routine order, each with its own set count. Absent for an
   * ordinary exercise. `slot` ties together blocks of the same slot (doing more
   * than one option); only the first is written back to the routine.
   */
  slot?: number;
  alts?: AltOption[];
};

export type AltOption = { exerciseId: string; setCount: number; unilateral?: boolean };

/** One saved routine entry. Entries sharing an altGroup form one slot. */
export type RoutineItem = { exerciseId: string; setCount: number; altGroup: number | null };

export type Draft = {
  v: 1;
  blocks: DraftBlock[];
  /** Set on the first End attempt and reused on retries, so End is idempotent. */
  finishKey?: string;
  /** When the most recent set got both its weight and reps (ms since epoch): the set timer counts from here. */
  lastSetAt?: number;
  /** The latest edit: which open logger made it and its count there. Tells this device's own saves from another's. */
  edit?: { by: string; n: number };
};

export type SessionSet = {
  exercise_id: string;
  side: Side | null;
  weight: number | null;
  unit: WeightUnit | null;
  reps: number;
  rir: number | null;
  /** "<block key>/<row key>": lets End attach a recording made during the workout to this saved set. */
  ref?: string;
  /** Absent = normal. */
  type?: Exclude<SetType, "normal">;
};

export type RowError = { blockKey: string; rowKey: string; message: string };

export const MAX_RIR = 10;

/** How a recording made during a workout points at a draft row until End saves it as a set. */
export const draftRowRef = (blockKey: string, rowKey: string) => `${blockKey}/${rowKey}`.slice(0, 120);
export const EMPTY_ROW: RowValues = { w: "", r: "", rir: "" };

export function rowKey(n: number, side: Side | null): string {
  return `${n}${side ? side[0].toUpperCase() : ""}`;
}

/** The rows a block shows, in order: 1, 2, … or 1L, 1R, 2L, 2R, … */
export function blockRows(block: Pick<DraftBlock, "setCount" | "unilateral">): { key: string; n: number; side: Side | null }[] {
  const out: { key: string; n: number; side: Side | null }[] = [];
  for (let n = 1; n <= block.setCount; n++) {
    for (const side of block.unilateral ? (["left", "right"] as const) : [null]) out.push({ key: rowKey(n, side), n, side });
  }
  return out;
}

const blank = (v: RowValues | undefined) => !v || (!v.w.trim() && !v.r.trim() && !v.rir.trim());
export const rowHasInput = (v: RowValues | undefined) => !blank(v);
export const blockHasInput = (b: DraftBlock) => blockRows(b).some((r) => rowHasInput(b.values[r.key]));

/** A new block: empty rows (previous values are shown as hints, never as entries). */
export function newBlock(key: string, exerciseId: string, setCount: number, unilateral: boolean, note = ""): DraftBlock {
  return { key, exerciseId, unilateral, setCount: Math.max(1, Math.min(30, setCount)), values: {}, note };
}

export function newDraft(blocks: DraftBlock[]): Draft {
  return { v: 1, blocks };
}

/** Reads a stored draft defensively (old or partial shapes become empty, never crash). */
export function parseDraft(raw: unknown): Draft | null {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as Draft).blocks)) return null;
  const blocks = (raw as Draft).blocks
    .filter((b) => b && typeof b.key === "string" && typeof b.exerciseId === "string")
    .map((b) => ({
      key: b.key,
      exerciseId: b.exerciseId,
      unilateral: Boolean(b.unilateral),
      setCount: Math.max(1, Math.min(30, Number(b.setCount) || 1)),
      values: Object.fromEntries(
        Object.entries(b.values && typeof b.values === "object" ? b.values : {}).map(([k, v]) => [
          k,
          {
            w: String((v as RowValues)?.w ?? ""),
            r: String((v as RowValues)?.r ?? ""),
            rir: String((v as RowValues)?.rir ?? ""),
            ...(ROW_TYPES.has(String((v as RowValues)?.t)) ? { t: (v as RowValues).t } : {}),
          },
        ]),
      ),
      note: typeof b.note === "string" ? b.note : "",
      ...(Number.isInteger(b.slot) && Array.isArray(b.alts) && b.alts.length > 1
        ? {
            slot: b.slot,
            alts: b.alts
              .filter((a) => a && typeof a.exerciseId === "string")
              .map((a) => ({ exerciseId: a.exerciseId, setCount: Math.max(1, Math.min(10, Number(a.setCount) || 2)), unilateral: Boolean(a.unilateral) })),
          }
        : {}),
    }));
  const finishKey = typeof (raw as Draft).finishKey === "string" ? (raw as Draft).finishKey : undefined;
  const lastSetAt = Number((raw as Draft).lastSetAt);
  const edit = (raw as Draft).edit;
  return {
    v: 1,
    blocks,
    ...(finishKey ? { finishKey } : {}),
    ...(Number.isFinite(lastSetAt) && lastSetAt > 0 ? { lastSetAt } : {}),
    ...(edit && typeof edit.by === "string" && edit.by && Number.isInteger(edit.n) ? { edit: { by: edit.by, n: edit.n } } : {}),
  };
}

/**
 * The draft as kept on the device: `base` is the server version it builds on, `dirty` = not known to be saved.
 * `synced` = the last copy this device and the server agreed on, so a later merge can tell who changed what.
 */
export type StoredDraft = { draft: Draft; base: number; dirty: boolean; synced?: Draft | null };

/** Marks a changed draft as the next edit made by logger `by`. */
export const stampEdit = (draft: Draft, by: string): Draft => ({ ...draft, edit: { by, n: (draft.edit?.by === by ? draft.edit.n : 0) + 1 } });

/** Whether the copy in storage (raw JSON) is still at the same edit as `draft`. */
export function sameEdit(raw: string | null, draft: Draft): boolean {
  try {
    const edit = parseDraft((JSON.parse(raw ?? "null") as StoredDraft | null)?.draft)?.edit;
    return Boolean(edit && draft.edit && edit.by === draft.edit.by && edit.n === draft.edit.n);
  } catch {
    return false;
  }
}

/**
 * Which copy a reopened session starts from: this device's (`local`, as read from storage) or the server's.
 * The device's copy is returned only when it's the newer one; null = use the server's.
 */
export function restoreLocal(local: unknown, server: { draft: unknown; version: number }): StoredDraft | null {
  const stored = local as StoredDraft | null;
  const draft = parseDraft(stored?.draft);
  if (!stored || !draft || !Number.isInteger(stored.base)) return null;
  // Newer than the page it came with (a page shown from the client cache can be a few saves behind), or
  // unsynced changes on top of the server's version.
  if (stored.base > server.version || (stored.dirty && stored.base === server.version)) return { draft, base: stored.base, dirty: Boolean(stored.dirty), synced: stored.dirty ? (stored.base === server.version ? parseDraft(server.draft) : parseDraft(stored.synced)) : draft };
  // The server moved on, but its copy is an earlier edit from this same logger: a save that was still on its way
  // when the page closed. A copy last saved by another device carries that device's stamp, and wins.
  const other = parseDraft(server.draft);
  if (!draft.edit || !other) return null;
  if (isOwnSave(other, draft)) return draft.edit.n > other.edit!.n ? { draft, base: server.version, dirty: true, synced: other } : null;
  // Another device saved in between: its numbers win, and this device's unsent ones are added to them.
  const synced = parseDraft(stored.synced);
  if (!stored.dirty || !synced || other.edit?.by === draft.edit.by) return null;
  const merged = mergeDrafts(synced, draft, other, "theirs");
  return sameBlocks(merged, other) ? null : { draft: stampEdit(merged, draft.edit.by), base: server.version, dirty: true, synced: other };
}

/** The server's copy is this same logger's current or earlier edit: nothing in it is news here. */
export const isOwnSave = (server: Draft, mine: Draft): boolean =>
  Boolean(server.edit && mine.edit && server.edit.by === mine.edit.by && server.edit.n <= mine.edit.n);

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** The same exercises and numbers, whatever order the rows are stored in; blank rows don't count. */
export function sameBlocks(a: Draft, b: Draft): boolean {
  const plain = (d: Draft) =>
    parseDraft(d)!.blocks.map((x) => ({ ...x, values: Object.entries(x.values).filter(([, v]) => rowHasInput(v) || v.t).sort(([p], [q]) => (p < q ? -1 : 1)) }));
  return same(plain(a), plain(b));
}

/**
 * Two devices changed the same workout: both sets of changes, against the last copy they shared (`synced`).
 * Decided per set, so one logged here and one logged there both stay. When both filled in the very same set,
 * `prefer` decides for the whole set: mixing the two would invent one nobody did. Nothing typed on either device
 * is dropped or hidden by the other removing, swapping or left/right-splitting its exercise.
 */
export function mergeDrafts(syncedRaw: Draft | null, mineRaw: Draft, theirsRaw: Draft, prefer: "mine" | "theirs"): Draft {
  const [synced, mine, theirs] = [parseDraft(syncedRaw), parseDraft(mineRaw)!, parseDraft(theirsRaw)!]; // one shape, so copies compare equal
  const pick = <T>(b: T | undefined, m: T, t: T): T => (same(m, t) || same(t, b) ? m : same(m, b) ? t : prefer === "mine" ? m : t);
  const find = (d: Draft | null, key: string) => d?.blocks.find((b) => b.key === key);
  const row = (b: DraftBlock | undefined, k: string): RowValues => b?.values[k] ?? EMPTY_ROW;
  const sameRow = (a: RowValues, b: RowValues) => a.w === b.w && a.r === b.r && a.rir === b.rir && a.t === b.t;
  // Rows with numbers in them that aren't in the shared copy.
  const typed = (b: DraftBlock, was: DraftBlock | undefined) =>
    blockRows(b).filter((r) => rowHasInput(b.values[r.key]) && !(was?.exerciseId === b.exerciseId && sameRow(b.values[r.key], row(was, r.key))));

  const extraKey = (b: DraftBlock) => `${b.key}+${b.exerciseId}${b.unilateral ? "+lr" : ""}`;
  const extra = new Map<string, { block: DraftBlock; from: "mine" | "theirs" }>(); // block key → the exercise that lost its place there, kept as well
  const both = (was: DraftBlock | undefined, m: DraftBlock, t: DraftBlock): DraftBlock => {
    const swapped = m.exerciseId !== t.exerciseId;
    if (swapped || (m.unilateral !== t.unilateral && typed(m, was).length && typed(t, was).length)) {
      // Numbers belong to one exercise in one mode (both sides, or left/right), so they're never mixed: one keeps
      // the place, the other is kept beside it. A choice an earlier merge made stands.
      const mineWins = find(theirs, extraKey(m)) ? false : find(mine, extraKey(t)) ? true
        : swapped ? pick(was?.exerciseId, m.exerciseId, t.exerciseId) === m.exerciseId : pick(was?.unilateral, m.unilateral, t.unilateral) === m.unilateral;
      const [win, lose] = mineWins ? [m, t] : [t, m];
      if (typed(lose, was).length) extra.set(m.key, { block: { ...lose, key: extraKey(lose) }, from: lose === m ? "mine" : "theirs" });
      return win;
    }
    const old = was?.exerciseId === m.exerciseId ? was : undefined;
    const shows = (d: DraftBlock, k: string) => blockRows(d).some((r) => r.key === k);
    const mergeRow = (k: string): RowValues => {
      const [b, x, y] = [row(old, k), row(m, k), row(t, k)];
      if (sameRow(x, y) || sameRow(y, b)) return x;
      if (sameRow(x, b)) return y;
      if (shows(m, k) !== shows(t, k)) return shows(m, k) ? x : y; // hidden by a mode switch there: the one on screen wins
      // Both changed this set. Parts only one of them filled in are put together (weight here, reps there).
      const clash = (["w", "r", "rir"] as const).some((f) => x[f].trim() && y[f].trim() && x[f] !== y[f]);
      if (clash) return prefer === "mine" ? x : y;
      const type = pick(b.t, x.t, y.t);
      return { w: x.w || y.w, r: x.r || y.r, rir: x.rir || y.rir, ...(type ? { t: type } : {}) };
    };
    const values: Record<string, RowValues> = {};
    for (const k of new Set([...Object.keys(m.values), ...Object.keys(t.values)])) {
      const v = mergeRow(k);
      if (rowHasInput(v) || v.t) values[k] = v;
    }
    // Switching modes hides the other mode's rows: never away from numbers just typed.
    const unilateral = typed(m, old).length ? m.unilateral : typed(t, old).length ? t.unilateral : pick(old?.unilateral, m.unilateral, t.unilateral);
    // A set removed on one device but filled in on the other stays.
    const needed = [m, t].flatMap((d) => typed(d, old).filter((r) => rowHasInput(values[r.key])).map((r) => r.n));
    const slotFrom = pick(old && { slot: old.slot, alts: old.alts }, { slot: m.slot, alts: m.alts }, { slot: t.slot, alts: t.alts });
    return {
      key: m.key,
      exerciseId: m.exerciseId,
      unilateral,
      setCount: Math.max(pick(old?.setCount, m.setCount, t.setCount), ...needed),
      values,
      note: pick(old?.note, m.note, t.note),
      ...(slotFrom.slot != null && slotFrom.alts ? { slot: slotFrom.slot, alts: slotFrom.alts } : {}),
    };
  };

  // The order: from whichever device moved exercises, else the server's. The other one's own additions keep their place.
  const order = (d: Draft, other: Draft) => d.blocks.map((b) => b.key).filter((k) => find(other, k));
  const moved = (d: Draft) => (synced ? !same(order(d, synced), order(synced, d)) : prefer === "mine");
  const [lead, rest] = moved(mine) && (!moved(theirs) || prefer === "mine") ? [mine, theirs] : [theirs, mine];
  const keys = lead.blocks.map((b) => b.key);
  rest.blocks.forEach((b, i) => {
    if (keys.includes(b.key)) return;
    const before = rest.blocks.slice(0, i).map((x) => x.key).reverse().find((k) => keys.includes(k));
    keys.splice(before ? keys.indexOf(before) + 1 : 0, 0, b.key);
  });

  const blocks: DraftBlock[] = [];
  for (const key of keys) {
    const [was, m, t] = [find(synced, key), find(mine, key), find(theirs, key)];
    if (m && t) blocks.push(both(was, m, t));
    else {
      const only = (m ?? t)!;
      if (!was || typed(only, was).length) blocks.push(only); // added here, or removed there after numbers were typed here
    }
    const more = extra.get(key);
    if (more && !keys.includes(more.block.key)) blocks.push(more.block);
  }
  // Already kept by an earlier merge: add what was typed since.
  for (const { block, from } of extra.values()) {
    const at = blocks.findIndex((b) => b.key === block.key);
    if (at >= 0 && blocks[at] !== block) blocks[at] = from === "mine" ? both(undefined, block, blocks[at]) : both(undefined, blocks[at], block);
  }
  const finishKey = mine.finishKey; // never the other device's: End would take its result for this one's
  const lastSetAt = Math.max(mine.lastSetAt ?? 0, theirs.lastSetAt ?? 0);
  return { v: 1, blocks, ...(finishKey ? { finishKey } : {}), ...(lastSetAt ? { lastSetAt } : {}), ...(mine.edit ? { edit: mine.edit } : {}) };
}

/**
 * Turns the draft into the sets End saves. Rows nobody touched are skipped (a
 * previous value shown as a hint is not an entry). A row with some input must be
 * complete: reps, plus weight for weighted exercises; RIR is optional (blank =
 * not recorded, which is different from 0). Rows hidden by the current mode
 * (both-sides vs left/right) are not saved.
 */
export function draftToSets(
  draft: Draft,
  exerciseById: Map<string, Pick<Exercise, "id" | "ranking_method">>,
  unit: WeightUnit,
): { sets: SessionSet[]; errors: RowError[] } {
  const sets: SessionSet[] = [];
  const errors: RowError[] = [];
  for (const block of draft.blocks) {
    const ex = exerciseById.get(block.exerciseId);
    if (!ex) continue;
    const bodyweight = ex.ranking_method === "max_reps";
    for (const row of blockRows(block)) {
      const v = block.values[row.key];
      if (!rowHasInput(v)) continue;
      const err = (message: string) => errors.push({ blockKey: block.key, rowKey: row.key, message });
      const reps = Number(v!.r);
      const weight = bodyweight ? null : Number(v!.w);
      const rir = v!.rir.trim() === "" ? null : Number(v!.rir);
      if (!bodyweight && !(weight! > 0)) {
        err("Add the weight, or clear this row.");
        continue;
      }
      if (!Number.isInteger(reps) || reps < 1 || reps > 200) {
        err("Add the reps, or clear this row.");
        continue;
      }
      if (rir !== null && (!Number.isInteger(rir) || rir < 0 || rir > MAX_RIR)) {
        err(`RIR is a whole number from 0 to ${MAX_RIR}.`);
        continue;
      }
      sets.push({
        exercise_id: block.exerciseId, side: row.side, weight, unit: bodyweight ? null : unit, reps, rir, ref: draftRowRef(block.key, row.key),
        ...(v!.t ? { type: v!.t } : {}),
      });
    }
  }
  return { sets, errors };
}

/**
 * Puts each slot's entries together (at its first entry's place) and numbers
 * the slots 1, 2, … in order; a "slot" of one exercise is just an exercise.
 * Two routines are the same when their normalized forms are equal.
 */
export function normalizeRoutine(items: RoutineItem[]): RoutineItem[] {
  const out: RoutineItem[] = [];
  const done = new Set<number>();
  let next = 1;
  for (const it of items) {
    if (it.altGroup == null) {
      out.push({ ...it, altGroup: null });
      continue;
    }
    if (done.has(it.altGroup)) continue;
    done.add(it.altGroup);
    const members = items.filter((x) => x.altGroup === it.altGroup).filter((x, i, all) => all.findIndex((y) => y.exerciseId === x.exerciseId) === i);
    if (members.length < 2) out.push({ ...members[0], altGroup: null });
    else {
      const g = next++;
      for (const m of members) out.push({ ...m, altGroup: g });
    }
  }
  return out;
}

/**
 * What "Save to routine" writes: the session's exercises in order, with each
 * slot's options kept (the one done this session gets this session's set count).
 * Extra blocks of a slot (doing more than one option) aren't written twice.
 */
export function draftToRoutine(draft: Draft): RoutineItem[] {
  const items: RoutineItem[] = [];
  const seen = new Set<number>();
  for (const b of draft.blocks) {
    if (b.slot == null || !b.alts?.length) {
      items.push({ exerciseId: b.exerciseId, setCount: b.setCount, altGroup: null });
      continue;
    }
    if (seen.has(b.slot)) continue;
    seen.add(b.slot);
    const alts = b.alts.some((a) => a.exerciseId === b.exerciseId) ? b.alts : [...b.alts, { exerciseId: b.exerciseId, setCount: b.setCount }];
    for (const a of alts) items.push({ exerciseId: a.exerciseId, setCount: a.exerciseId === b.exerciseId ? b.setCount : a.setCount, altGroup: b.slot });
  }
  return normalizeRoutine(items);
}

const sameRoutine = (a: RoutineItem[], b: RoutineItem[]) =>
  a.length === b.length && a.every((x, i) => x.exerciseId === b[i].exerciseId && x.setCount === b[i].setCount && x.altGroup === b[i].altGroup);

/** True when the session's exercise list (order, set counts, slots) differs from the saved routine. */
export function differsFromRoutine(draft: Draft, routine: RoutineItem[]): boolean {
  return !sameRoutine(draftToRoutine(draft), normalizeRoutine(routine));
}

/**
 * The draft a new session starts with, built from the routine as saved right
 * now (on the server, so a stale page can't start an old routine). A slot
 * becomes one block showing the option you did most recently (else the first).
 */
export function routineToDraft(
  routine: (RoutineItem & { key: string })[],
  opts: { unilateral: (exerciseId: string) => boolean; lastDone: string[] },
): Draft {
  const blocks: DraftBlock[] = [];
  const norm = normalizeRoutine(routine);
  const keyOf = new Map(routine.map((r) => [r.exerciseId, r.key]));
  const done = new Set<number>();
  for (const it of norm) {
    if (it.altGroup == null) {
      blocks.push(newBlock(keyOf.get(it.exerciseId) ?? it.exerciseId, it.exerciseId, it.setCount, opts.unilateral(it.exerciseId)));
      continue;
    }
    if (done.has(it.altGroup)) continue;
    done.add(it.altGroup);
    const alts = norm.filter((x) => x.altGroup === it.altGroup).map((x) => ({ exerciseId: x.exerciseId, setCount: x.setCount, unilateral: opts.unilateral(x.exerciseId) }));
    const pick = opts.lastDone.find((id) => alts.some((a) => a.exerciseId === id)) ?? alts[0].exerciseId;
    const chosen = alts.find((a) => a.exerciseId === pick)!;
    blocks.push({ ...newBlock(`slot${it.altGroup}-${keyOf.get(pick) ?? pick}`, pick, chosen.setCount, opts.unilateral(pick)), slot: it.altGroup, alts });
  }
  return newDraft(blocks);
}

/** Switches a slot block to another option: its set count comes along, entries are cleared. */
/**
 * An alternative was just saved to the routine for block `key`: that block's slot gets `alts` as its options, on
 * every block of the slot (the options show on its first block). A block not yet in a slot gets a new slot number
 * unique in this draft. Draft slot numbers are the session's own: the routine's group numbers are renumbered when
 * it's read back, so they must never be used here (a clash hid another slot's options).
 */
export function withSlotOptions(draft: Draft, key: string, alts: AltOption[]): Draft {
  const block = draft.blocks.find((b) => b.key === key);
  if (!block) return draft;
  const slot = block.slot ?? Math.max(0, ...draft.blocks.map((b) => b.slot ?? 0)) + 1;
  return {
    ...draft,
    blocks: draft.blocks.map((b) => (b.key === key || (block.slot != null && b.slot === block.slot) ? { ...b, slot, alts } : b)),
  };
}

export function switchOption(block: DraftBlock, exerciseId: string): DraftBlock {
  const alts = (block.alts ?? []).map((a) => (a.exerciseId === block.exerciseId ? { ...a, setCount: block.setCount, unilateral: block.unilateral } : a));
  const target = alts.find((a) => a.exerciseId === exerciseId);
  return { ...block, alts, exerciseId, setCount: target?.setCount ?? block.setCount, values: {}, unilateral: Boolean(target?.unilateral) };
}

/** Another option of the same slot, done in this session as well (its own block, its own history). */
export function alsoOption(block: DraftBlock, exerciseId: string, key: string): DraftBlock {
  const target = block.alts?.find((a) => a.exerciseId === exerciseId);
  return { ...newBlock(key, exerciseId, target?.setCount ?? block.setCount, Boolean(target?.unilateral)), slot: block.slot, alts: block.alts };
}

/**
 * The rows that count as a done set: weight and reps filled in (reps alone for bodyweight exercises).
 * Keys are "<block key>/<row key>".
 */
export function doneRows(draft: Pick<Draft, "blocks">, isBodyweight: (exerciseId: string) => boolean): Set<string> {
  const done = new Set<string>();
  for (const b of draft.blocks)
    for (const r of blockRows(b)) {
      const v = b.values[r.key];
      if (v && v.r.trim() && (isBodyweight(b.exerciseId) || v.w.trim())) done.add(`${b.key}/${r.key}`);
    }
  return done;
}
