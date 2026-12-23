"use server";

import { notFound } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { communityEnabled } from "@/lib/community/flag";
import { MESSAGE_MAX, type Message } from "@/lib/community/messages";
import { rpc } from "@/lib/data";
import { AppError, GENERIC_ERROR } from "@/lib/errors";
import { notifyMessage } from "@/lib/push/send";
import { createClient, type ServerSupabase } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const uuid = z.uuid();

// No revalidatePath: the open screens fetch what's new themselves, and dropping every cached page per message would be slow.
async function run<T>(fn: (db: ServerSupabase) => Promise<T>): Promise<ActionResult<T>> {
  if (!communityEnabled()) notFound();
  try {
    return { ok: true, data: await fn(await createClient()) };
  } catch (e) {
    return { ok: false, error: e instanceof AppError ? e.message : GENERIC_ERROR };
  }
}

/** `clientId` is made once per message, so trying again after a lost answer doesn't send it twice. */
export async function sendMessage(to: string, clientId: string, body: string) {
  const res = await run((db) => rpc<Pick<Message, "id" | "created_at"> & { chat_id: string }>(db, "send_message", { p_to: uuid.parse(to), p_client_id: uuid.parse(clientId), p_body: z.string().max(MESSAGE_MAX * 2).parse(body) }));
  if (res.ok) after(() => notifyMessage(res.data.id));
  return res;
}
const onChat = (fn: string) => async (id: string) => run<void>((db) => rpc(db, fn, { p_chat: uuid.parse(id) }));
export async function acceptChat(id: string) {
  return onChat("accept_chat")(id);
}
export async function declineChat(id: string) {
  return onChat("decline_chat")(id);
}
export async function clearChat(id: string) {
  return onChat("clear_chat")(id);
}
export async function markChatRead(id: string) {
  return onChat("read_chat")(id);
}
export async function unsendMessage(id: string) {
  return run<void>((db) => rpc(db, "unsend_message", { p_id: uuid.parse(id) }));
}
