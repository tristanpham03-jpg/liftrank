"use server";

import { revalidatePath } from "next/cache";
import { RedirectType, redirect } from "next/navigation";
import { z } from "zod";
import { communityEnabled } from "@/lib/community/flag";
import { PROGRESS_BUCKET, smallPath } from "@/lib/community/progress";
import { getMyProfile, rpc } from "@/lib/data";
import { AppError, GENERIC_ERROR } from "@/lib/errors";
import { createClient, type ServerSupabase } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

async function run<T>(fn: (db: ServerSupabase) => Promise<T>): Promise<ActionResult<T>> {
  if (!communityEnabled()) return { ok: false, error: GENERIC_ERROR };
  try {
    const data = await fn(await createClient());
    // Your profile, the photo's page and Compare all show it.
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof AppError ? e.message : GENERIC_ERROR };
  }
}

const id = z.uuid();
const details = z.object({
  pose: z.enum(["front", "side", "back"]),
  takenOn: z.iso.date(),
  audience: z.enum(["community", "followers", "friends"]).nullable(),
  confirmBroad: z.boolean(),
});
const file = z.object({
  path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/),
  width: z.number().int().min(1).max(4096),
  height: z.number().int().min(1).max(4096),
});

export async function addPhotoAction(photo: z.infer<typeof file>, input: z.infer<typeof details>) {
  return run(async (db) => {
    const f = file.parse(photo);
    const d = details.parse(input);
    return rpc<string>(db, "add_progress_photo", {
      p_path: f.path, p_width: f.width, p_height: f.height,
      p_pose: d.pose, p_taken_on: d.takenOn, p_audience: d.audience, p_confirm_broad: d.confirmBroad,
    });
  });
}

export async function updatePhotoAction(photoId: string, input: z.infer<typeof details>) {
  return run(async (db) => {
    const d = details.parse(input);
    await rpc(db, "update_progress_photo", { p_id: id.parse(photoId), p_pose: d.pose, p_taken_on: d.takenOn, p_audience: d.audience, p_confirm_broad: d.confirmBroad });
  });
}

/** Goes back to your photos itself: the deleted photo's page would otherwise refresh into "not found" first. */
export async function deletePhotoAction(photoId: string) {
  const res = await run(async (db) => {
    const path = await rpc<string>(db, "delete_progress_photo", { p_id: id.parse(photoId) });
    // The photo is gone either way; the daily job picks up any file this misses.
    const { error } = await db.storage.from(PROGRESS_BUCKET).remove([path, smallPath(path)]);
    if (error) console.warn("[progress photos] couldn't remove files; the daily cleanup will", error.message);
  });
  if (!res.ok) return res;
  const me = await getMyProfile();
  redirect(`/u/${me!.username}?tab=photos`, RedirectType.replace);
}
