import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageBar } from "@/components/community/post-card";
import { BackButton } from "@/components/nav/back-button";
import { communityEnabled } from "@/lib/community/flag";
import type { Chat } from "@/lib/community/messages";
import { requireProfile, rpc } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { getTimeZone } from "@/lib/timezone";
import { InboxList } from "./inbox";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage() {
  if (!communityEnabled()) notFound();
  await requireProfile();
  const supabase = await createClient();
  const [chats, requests, tz] = await Promise.all([rpc<Chat[]>(supabase, "my_chats", { p_requests: false }), rpc<Chat[]>(supabase, "my_chats", { p_requests: true }), getTimeZone()]);
  return (
    <>
      <PageBar title="Messages" back={<BackButton fallback="/community" />} />
      <InboxList initial={{ chats, requests }} tz={tz} />
    </>
  );
}
