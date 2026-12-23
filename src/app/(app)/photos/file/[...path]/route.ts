import { communityEnabled } from "@/lib/community/flag";
import { PROGRESS_BUCKET } from "@/lib/community/progress";
import { gone, servePhoto } from "@/lib/community/serve-photo";
import { getUserId } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}(-s)?\.(webp|jpg)$/;

/**
 * A progress photo (or its small copy), for someone who may see it right now. Checked on every request, like
 * community/photo: making a photo private, deleting it or blocking someone takes effect at once, even for a saved
 * address. The proxy skips image addresses, so this route does its own checks.
 */
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  if (!communityEnabled() || !PATH.test(path)) return gone();
  const viewerId = await getUserId();
  if (!viewerId) return gone();
  const supabase = await createClient();
  // Row-level security applies the photo's rule (can_view_progress_photo).
  const { data: row } = await supabase.from("progress_photos").select("id, user_id").eq("path", path.replace(/-s\.(webp|jpg)$/, ".$1")).maybeSingle();
  if (!row) return gone();
  return servePhoto(request, supabase, { bucket: PROGRESS_BUCKET, path, id: row.id, ownerId: row.user_id, viewerId, marked: true });
}
