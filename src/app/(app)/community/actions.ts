"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { communityEnabled } from "@/lib/community/flag";
import { FIRST_POST_COOKIE } from "@/lib/community/first-post";
import { communitySource } from "@/lib/community/source";
import { AppError, GENERIC_ERROR, friendlyError } from "@/lib/errors";
import { postError } from "@/lib/community/rules";
import { getUserId, rpc } from "@/lib/data";
import { SITE_URL } from "@/lib/env";
import { notifyActivity } from "@/lib/push/send";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

async function run<T = undefined>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    // Everywhere: profiles show posts and followers too.
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof AppError ? e.message : GENERIC_ERROR };
  }
}

/** Phones hear about what you just did (when there is anything to hear about). */
async function tellPhones() {
  const me = await getUserId();
  if (me) after(() => notifyActivity(me));
}

const uuid = z.uuid();
const newPost = z.object({
  clientId: uuid,
  body: z.string().max(4000),
  category: z.enum(["form_check", "physique", "question"]).nullable(),
  audience: z.enum(["community", "followers", "friends"]),
  commentsEnabled: z.boolean(),
  confirmBroad: z.boolean(),
  photos: z
    .array(z.object({
      path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/),
      width: z.number().int().min(1).max(4096),
      height: z.number().int().min(1).max(4096),
    }))
    .max(4),
});

function parsePhotos(raw: FormDataEntryValue | null): unknown {
  try {
    return JSON.parse(String(raw || "[]"));
  } catch {
    return null;
  }
}

export type ComposerState = { error?: string } | null;

export async function createPostAction(_prev: ComposerState, form: FormData): Promise<ComposerState> {
  const parsed = newPost.safeParse({
    clientId: form.get("clientId"),
    body: String(form.get("body") ?? ""),
    category: (form.get("category") as string) || null,
    audience: form.get("audience"),
    commentsEnabled: form.get("comments") === "on",
    confirmBroad: form.get("confirmBroad") === "on",
    photos: parsePhotos(form.get("photos")),
  });
  if (!parsed.success) return { error: GENERIC_ERROR };
  const input = parsed.data;
  const local = postError(input.body, input.category, input.audience, input.confirmBroad, input.photos.length);
  if (local) return { error: friendlyError({ message: local }) };
  let id: string;
  try {
    id = await (await communitySource()).createPost(input);
  } catch (e) {
    return { error: e instanceof AppError ? e.message : GENERIC_ERROR };
  }
  revalidatePath("/", "layout");
  redirect(`/community/p/${id}`);
}

export async function deletePostAction(postId: string) {
  const r = await run(async () => (await communitySource()).deletePost(uuid.parse(postId)));
  if (r.ok) redirect("/community");
  return r;
}

export async function addCommentAction(postId: string, body: string, parentId: string | null) {
  return run(async () => {
    await (await communitySource()).addComment(uuid.parse(postId), body.slice(0, 2000), parentId ? uuid.parse(parentId) : null);
    await tellPhones();
  });
}

export async function deleteCommentAction(commentId: string) {
  return run(async () => (await communitySource()).deleteComment(uuid.parse(commentId)));
}

export async function setHelpfulAction(commentId: string, helpful: boolean) {
  return run(async () => (await communitySource()).setHelpful(uuid.parse(commentId), helpful));
}

export async function followAction(username: string, follow: boolean) {
  return run(async () => {
    const s = await communitySource();
    const name = z.string().regex(/^[a-z0-9_]{3,20}$/).parse(username);
    await (follow ? s.follow(name) : s.unfollow(name));
    if (follow) await tellPhones();
  });
}

export async function reportAction(type: "post" | "comment", id: string, category: string, details: string) {
  return run(async () => {
    const t = z.enum(["post", "comment"]).parse(type);
    const c = z.enum(["spam", "harassment", "inappropriate", "other"]).parse(category);
    await (await communitySource()).report(t, uuid.parse(id), c, details.slice(0, 500));
  });
}

/** Set here, not in the browser: Safari forgets cookies made by a page's own script after a week. */
export async function hideFirstPostCard() {
  (await cookies()).set(FIRST_POST_COOKIE, "1", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: SITE_URL.startsWith("https://") });
}

/** No revalidation: the button already shows it, and refetching the feed would move posts under your finger. */
export async function likePostAction(postId: string, like: boolean): Promise<ActionResult> {
  try {
    await (await communitySource()).setLike(uuid.parse(postId), z.boolean().parse(like));
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof AppError ? e.message : GENERIC_ERROR };
  }
}

/** Moderators only; mod_set_verified refuses anyone else. */
export async function setVerifiedAction(userId: string, verified: boolean) {
  if (!communityEnabled()) notFound();
  return run<void>(async () => rpc(await createClient(), "mod_set_verified", { p_user: uuid.parse(userId), p_verified: z.boolean().parse(verified) }));
}
