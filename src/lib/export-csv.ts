/** Builds the "Export your data" CSV files. Pure functions: the route reads the rows, these format them. */

type Cell = string | number | null | undefined;

/**
 * One CSV cell. Numbers go out as they are. Text is quoted when it needs to be, and text a spreadsheet would run
 * as a formula (starting with = + - @, tab or carriage return) gets a leading apostrophe so it stays text.
 */
export function csvCell(value: Cell): string {
  if (value == null) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows to CSV text (CRLF line ends, as spreadsheets expect), with a UTF-8 byte-order mark so Excel reads accents. */
export function toCsv(header: string[], rows: Cell[][]): string {
  return "\uFEFF" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export type ExportSet = {
  local_date: string;
  session_id: string | null;
  exercise_id: string;
  set_number: number;
  side: string | null;
  set_type?: string | null;
  entered_weight: number | null;
  entered_unit: string | null;
  weight_kg: number | null;
  reps: number;
  rir: number | null;
};
export type ExportSession = { id: string; day_name: string; notes: string | null; exercise_notes: Record<string, string> | null };

const SET_TYPE_LABEL: Record<string, string> = { warmup: "Warm-up", drop: "Drop set", failure: "Failure" };
const round = (n: number | null, places = 2) => (n == null ? null : Math.round(Number(n) * 10 ** places) / 10 ** places);

export const WORKOUT_HEADER = ["Date", "Workout", "Exercise", "Set", "Set type", "Side", "Weight", "Unit", "Weight (kg)", "Reps", "RIR", "Workout notes", "Exercise notes"];

/** One line per saved set. Workout and exercise notes repeat on each of that workout's / exercise's rows. */
export function workoutRows(sets: ExportSet[], sessions: Map<string, ExportSession>, exerciseName: (id: string) => string): Cell[][] {
  return sets.map((s) => {
    const session = s.session_id ? sessions.get(s.session_id) : undefined;
    return [
      s.local_date,
      session?.day_name ?? "",
      exerciseName(s.exercise_id),
      s.set_number,
      SET_TYPE_LABEL[s.set_type ?? ""] ?? "Normal",
      s.side === "left" ? "Left" : s.side === "right" ? "Right" : "",
      s.entered_weight == null ? null : Number(s.entered_weight),
      s.entered_unit ?? "",
      round(s.weight_kg),
      s.reps,
      s.rir,
      session?.notes ?? "",
      session?.exercise_notes?.[s.exercise_id] ?? "",
    ];
  });
}

export type ExportLift = {
  performed_at: string;
  exercise_id: string;
  entered_weight: number | null;
  entered_unit: string | null;
  weight_kg: number | null;
  reps: number;
  visibility: string;
  verification_status: string;
  notes: string | null;
};

export const LIFT_HEADER = ["Performed at (UTC)", "Exercise", "Weight", "Unit", "Weight (kg)", "Reps", "Visibility", "Verification", "Notes"];

/** One line per leaderboard lift that isn't deleted. */
export function liftRows(lifts: ExportLift[], exerciseName: (id: string) => string): Cell[][] {
  return lifts.map((l) => [
    l.performed_at,
    exerciseName(l.exercise_id),
    l.entered_weight == null ? null : Number(l.entered_weight),
    l.entered_unit ?? "",
    round(l.weight_kg),
    l.reps,
    l.visibility,
    l.verification_status.replace(/_/g, " "),
    l.notes ?? "",
  ]);
}
