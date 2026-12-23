import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ServerSupabase } from "@/lib/supabase/server";
import { watermark } from "./watermark";

/** Bump when the mark's look changes, so photos already in a browser are fetched again. */
const MARK = "m1";
export const gone = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });

/**
 * A photo the caller has ALREADY checked this person may see (through row-level security). Yours come as they are.
 * Other people's are read by the server (the bucket itself only answers the owner: photo_privacy.sql), and physique
 * photos carry the viewer's username. If it can't be drawn, the photo isn't served.
 */
export async function servePhoto(
  request: Request,
  db: ServerSupabase,
  photo: { bucket: string; path: string; id: string; ownerId: string; viewerId: string; marked: boolean },
): Promise<Response> {
  const { bucket, path, id, ownerId, viewerId } = photo;
  const mine = ownerId === viewerId;
  const marked = photo.marked && !mine;
  // Whose copy it is belongs in the tag: a copy cached for one account must never pass for another's.
  const tag = `"${id}${path.includes("-s.") ? "-s" : ""}${marked ? `-${MARK}-${viewerId}` : ""}"`;
  const headers = { ETag: tag, "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" };
  if (request.headers.get("if-none-match")?.includes(tag)) return new Response(null, { status: 304, headers });
  const type = path.endsWith(".webp") ? "image/webp" : "image/jpeg";
  try {
    const { data: file } = await (mine ? db : createAdminClient()).storage.from(bucket).download(path);
    if (!file) return gone();
    if (!marked) return new Response(file, { headers: { ...headers, "Content-Type": type } });
    const { data: me } = await db.from("profiles").select("username").eq("id", viewerId).maybeSingle();
    if (!me?.username) return gone();
    return new Response(await watermark(file, me.username, type), { headers: { ...headers, "Content-Type": type } });
  } catch (e) {
    console.error("[photo] not served", e instanceof Error ? e.message : e);
    return new Response("Unavailable", { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
