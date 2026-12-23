"use server";

import { notFound } from "next/navigation";
import { z } from "zod";
import { rpc } from "@/lib/data";
import { AppError, GENERIC_ERROR } from "@/lib/errors";
import { pushKey } from "@/lib/push/send";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const device = z.object({ endpoint: z.url().max(1000), keys: z.object({ p256dh: z.string().max(120), auth: z.string().max(60) }) });

async function run(fn: string, args: () => Record<string, string>): Promise<ActionResult> {
  if (!pushKey()) notFound();
  try {
    await rpc(await createClient(), fn, args());
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof AppError ? e.message : GENERIC_ERROR };
  }
}

/** Notifies you on this device about new messages. */
export async function savePush(input: unknown) {
  return run("save_push_subscription", () => {
    const d = device.parse(input);
    return { p_endpoint: d.endpoint, p_p256dh: d.keys.p256dh, p_auth: d.keys.auth };
  });
}
export async function removePush(endpoint: string) {
  return run("remove_push_subscription", () => ({ p_endpoint: z.url().max(1000).parse(endpoint) }));
}
