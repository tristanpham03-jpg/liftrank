"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { communityEnabled } from "@/lib/community/flag";
import type { PersonCard } from "@/lib/community/people";
import { rpc } from "@/lib/data";
import { AppError, GENERIC_ERROR } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

export async function findPeople(query: string): Promise<ActionResult<PersonCard[]>> {
  if (!communityEnabled()) notFound();
  const q = String(query).trim().slice(0, 40);
  if (q.length < 2) return { ok: true, data: [] };
  try {
    return { ok: true, data: await rpc<PersonCard[]>(await createClient(), "find_people", { p_query: q }) };
  } catch (e) {
    return { ok: false, error: e instanceof AppError ? e.message : GENERIC_ERROR };
  }
}

export async function removeFollower(userId: string): Promise<ActionResult> {
  if (!communityEnabled()) notFound();
  try {
    await rpc(await createClient(), "remove_follower", { p_user: z.uuid().parse(userId) });
  } catch (e) {
    return { ok: false, error: e instanceof AppError ? e.message : GENERIC_ERROR };
  }
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
