import { getCatalog, getUserId } from "@/lib/data";
import { LIFT_HEADER, WORKOUT_HEADER, liftRows, toCsv, workoutRows, type ExportLift, type ExportSession, type ExportSet } from "@/lib/export-csv";
import { createClient } from "@/lib/supabase/server";

/** Pages of this size: PostgREST caps a response at 1,000 rows, so a long history is read in pages, never cut off. */
const PAGE = 1000;
/** A ceiling well past any real history (30 sets a day for 25+ years), so a runaway loop can't hold the request. */
const MAX_ROWS = 300_000;

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[] | null> {
  const out: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) return null;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

/**
 * GET /settings/export?kind=workouts|lifts — the signed-in user's own data as a CSV file.
 * Reads go through the user's own client, so RLS limits them to their rows.
 */
export async function GET(request: Request) {
  const userId = await getUserId();
  if (!userId) return new Response("Sign in to export your data.", { status: 401 });
  const kind = new URL(request.url).searchParams.get("kind") === "lifts" ? "lifts" : "workouts";
  const supabase = await createClient();
  const catalog = await getCatalog();
  const names = new Map(catalog.map((e) => [e.id, e.name]));
  const exerciseName = (id: string) => names.get(id) ?? "Unknown exercise";

  let csv: string;
  if (kind === "workouts") {
    const [sets, sessions] = await Promise.all([
      // select("*") so the file picks up new columns (set type) as soon as they exist.
      readAll<ExportSet & { id: string }>((from, to) =>
        supabase.from("training_sets").select("*").eq("user_id", userId)
          .order("local_date").order("created_at").order("set_number").order("id").range(from, to)),
      readAll<ExportSession>((from, to) =>
        supabase.from("training_sessions").select("id, day_name, notes, exercise_notes").eq("user_id", userId)
          .eq("status", "completed").order("id").range(from, to)),
    ]);
    if (!sets || !sessions) return new Response("Couldn't read your workouts. Try again.", { status: 500 });
    csv = toCsv(WORKOUT_HEADER, workoutRows(sets, new Map(sessions.map((s) => [s.id, s])), exerciseName));
  } else {
    const lifts = await readAll<ExportLift>((from, to) =>
      supabase.from("lifts")
        .select("performed_at, exercise_id, entered_weight, entered_unit, weight_kg, reps, visibility, verification_status, notes, id")
        .eq("user_id", userId).is("deleted_at", null).order("performed_at").order("id").range(from, to));
    if (!lifts) return new Response("Couldn't read your lifts. Try again.", { status: 500 });
    csv = toCsv(LIFT_HEADER, liftRows(lifts, exerciseName));
  }

  const day = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="SBLift-${kind}-${day}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
