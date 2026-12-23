"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { communityEnabled } from "@/lib/community/flag";
import { rpc } from "@/lib/data";
import { AppError, GENERIC_ERROR } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/** `show`: null = not listed. */
export async function setNearMe(show: "gym" | "city" | null): Promise<ActionResult> {
  if (!communityEnabled()) notFound();
  try {
    await rpc(await createClient(), "set_near_me", { p_listed: show !== null, p_show_gym: show !== "city" });
  } catch (e) {
    return { ok: false, error: e instanceof AppError ? e.message : GENERIC_ERROR };
  }
  revalidatePath("/community/near");
  return { ok: true, data: undefined };
}
