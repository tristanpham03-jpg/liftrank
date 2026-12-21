import type { Cursor } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Keyset cursor for feeds: the last post's (created_at, id), as one URL-safe string. */
export function encodeCursor(c: Cursor): string {
  return Buffer.from(`${c.at}|${c.id}`, "utf8").toString("base64url");
}

export function decodeCursor(s: string | null | undefined): Cursor | null {
  if (!s || s.length > 200) return null;
  try {
    const [at, id, extra] = Buffer.from(s, "base64url").toString("utf8").split("|");
    if (extra !== undefined || !UUID.test(id ?? "") || Number.isNaN(Date.parse(at ?? ""))) return null;
    return { at, id };
  } catch {
    return null;
  }
}
