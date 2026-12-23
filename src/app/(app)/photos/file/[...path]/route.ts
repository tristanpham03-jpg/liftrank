import { communityEnabled } from "@/lib/community/flag";
import { createClient } from "@/lib/supabase/server";

const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}(-s)?\.(webp|jpg)$/;
const gone = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });

/**
 * A progress photo (or its small copy), for someone who may see it right now. Checked on every request, like
 * community/photo: making a photo private, deleting it or blocking someone takes effect at once, even for a saved
 * address. The proxy skips image addresses, so this route does its own checks.
 */
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  if (!communityEnabled() || !PATH.test(path)) return gone();
  const supabase = await createClient();
  // Row-level security applies the photo's rule (can_view_progress_photo).
  const { data: row } = await supabase.from("progress_photos").select("id").eq("path", path.replace(/-s\.(webp|jpg)$/, ".$1")).maybeSingle();
  if (!row) return gone();
  const tag = `"${row.id}${path.includes("-s.") ? "-s" : ""}"`;
  const headers = { ETag: tag, "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" };
  if (request.headers.get("if-none-match")?.includes(tag)) return new Response(null, { status: 304, headers });
  const { data: file } = await supabase.storage.from("progress-photos").download(path);
  if (!file) return gone();
  return new Response(file, { headers: { ...headers, "Content-Type": path.endsWith(".webp") ? "image/webp" : "image/jpeg" } });
}
