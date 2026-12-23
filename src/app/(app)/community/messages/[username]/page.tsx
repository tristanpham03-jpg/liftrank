import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { communityEnabled } from "@/lib/community/flag";
import { MESSAGES_PAGE, type Thread } from "@/lib/community/messages";
import { requireProfile, rpc } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import type { PublicProfile } from "@/lib/types";
import { getTimeZone } from "@/lib/timezone";
import { ChatView } from "./chat-view";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage({ params }: { params: Promise<{ username: string }> }) {
  if (!communityEnabled()) notFound();
  const { username } = await params;
  await requireProfile();
  const supabase = await createClient();
  const person = await rpc<PublicProfile | null>(supabase, "get_profile", { p_username: decodeURIComponent(username) });
  if (!person || person.relationship === "self" || person.relationship === "blocked") notFound();
  const [thread, tz] = await Promise.all([rpc<Thread | null>(supabase, "get_chat", { p_user: person.id, p_limit: MESSAGES_PAGE }), getTimeZone()]);
  if (!thread) notFound();
  return <ChatView key={person.id} initial={thread} tz={tz} />;
}
