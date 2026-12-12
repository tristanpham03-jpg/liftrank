import { formatDate } from "@/lib/dates";
import type { Recording, RecordingSet } from "./types";

/*
 * The video library: every recording, grouped by the workout it came from.
 * A recording belongs to a workout directly (filmed during it) or through the
 * set it shows (added later from exercise history). Anything else is grouped
 * by the day it was recorded.
 */

/** At most this many at once: delete and save act on a selection. */
export const LIBRARY_BATCH = 50;
/** A browser holds each video in memory before saving it, so it saves fewer at once than the app. */
export const BROWSER_SAVE_MAX = 10;

export type LibraryRecording = Recording & { set: (RecordingSet & { session_id?: string | null }) | null };
export type LibrarySession = { id: string; day_name: string; local_date: string; status: "active" | "completed" | "discarded" };
export type LibraryPage = { items: LibraryRecording[]; sessions: LibrarySession[]; more: boolean };
export type SaveItem = { id: string; url: string; mime: string; fileName: string };

export type LibraryGroup = {
  key: string;
  title: string;
  /** "Dec 3, 2026" */
  date: string;
  session: LibrarySession | null;
  items: LibraryRecording[];
};

export function sessionOf(r: Pick<LibraryRecording, "session_id" | "set">): string | null {
  return r.session_id ?? r.set?.session_id ?? null;
}

const dateLabel = (iso: string, timeZone: string) => formatDate(iso, timeZone, { month: "short", day: "numeric", year: "numeric" });

/**
 * Groups recordings (newest first) by workout, keeping the order of each group's newest recording.
 * A workout that's been deleted (or never existed) falls back to the recording's day.
 */
export function groupLibrary(items: LibraryRecording[], sessions: Map<string, LibrarySession>, timeZone: string): LibraryGroup[] {
  const groups = new Map<string, LibraryGroup>();
  for (const r of items) {
    const sid = sessionOf(r);
    const session = sid ? (sessions.get(sid) ?? null) : null;
    const when = r.recorded_at ?? r.created_at;
    let key: string;
    let title: string;
    let date: string;
    if (session) {
      key = `session:${session.id}`;
      title = session.day_name;
      date = dateLabel(`${session.local_date}T12:00:00Z`, "UTC");
    } else {
      date = dateLabel(when, timeZone);
      key = `day:${date}`;
      title = "Other videos";
    }
    const g = groups.get(key);
    if (g) g.items.push(r);
    else groups.set(key, { key, title, date, session, items: [r] });
  }
  return [...groups.values()];
}

const EXT: Record<string, string> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };

/** "Barbell-Bench-Press-2026-12-03.mp4": readable in Photos and Downloads; letters, digits and dashes only. */
export function saveFileName(r: { id: string; mime: string; title: string | null; recorded_at: string | null; created_at: string; exercise: { name: string } | null }): string {
  const base = (r.title || r.exercise?.name || "SBLift")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "SBLift";
  const day = (r.recorded_at ?? r.created_at).slice(0, 10);
  return `${base}-${day}-${r.id.slice(0, 4)}.${EXT[r.mime] ?? "mp4"}`;
}
