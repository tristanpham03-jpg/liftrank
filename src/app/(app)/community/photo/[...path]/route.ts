import { communityEnabled } from "@/lib/community/flag";
import { createClient } from "@/lib/supabase/server";

const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/;
const gone = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });

/**
 * A photo on a post, for someone who may see that post right now. Not a signed storage link: those keep working
 * from the CDN's cache after the photo is deleted (measured on staging, 2026-12-21). Here access is checked on
 * every request, so deleting, removing or blocking takes effect at once; an unchanged photo costs only a 304.
 *
 * The proxy skips image addresses (its matcher), so this route does its own flag and access checks, and the
 * Supabase client here refreshes an expired session itself (route handlers may set cookies).
 */
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  if (!communityEnabled() || !PATH.test(path)) return gone();
  const supabase = await createClient();
  // Row-level security applies the post's own rule (can_view_post_photos).
  const { data: row } = await supabase.from("post_photos").select("id").eq("path", path).maybeSingle();
  if (!row) return gone();
  const headers = { ETag: `"${row.id}"`, "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" };
  if (request.headers.get("if-none-match")?.includes(row.id)) return new Response(null, { status: 304, headers });
  const { data: file } = await supabase.storage.from("post-photos").download(path);
  if (!file) return gone();
  return new Response(file, { headers: { ...headers, "Content-Type": path.endsWith(".webp") ? "image/webp" : "image/jpeg" } });
}
