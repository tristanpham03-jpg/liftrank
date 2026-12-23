import { communityEnabled } from "@/lib/community/flag";
import { gone, servePhoto } from "@/lib/community/serve-photo";
import { PHOTO_BUCKET } from "@/lib/community/source";
import { getUserId } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/;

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
  const viewerId = await getUserId();
  if (!viewerId) return gone();
  const supabase = await createClient();
  // Row-level security applies the post's own rule (can_view_post_photos).
  const { data: row } = await supabase.from("post_photos").select("id, post_id").eq("path", path).maybeSingle();
  if (!row) return gone();
  // The folder is the author's id (can_upload_post_photo). A moderator with an open report can see the photo but not
  // always the post; without its category, it's marked.
  const { data: post } = await supabase.from("posts").select("feedback_category").eq("id", row.post_id).maybeSingle();
  return servePhoto(request, supabase, {
    bucket: PHOTO_BUCKET, path, id: row.id, ownerId: path.split("/")[0], viewerId, marked: !post || post.feedback_category === "physique",
  });
}
