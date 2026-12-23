import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MessageNotificationsOffer } from "@/components/community/message-notifications";
import { PageBar } from "@/components/community/post-card";
import { BackButton } from "@/components/nav/back-button";
import { communityEnabled } from "@/lib/community/flag";
import type { Chat } from "@/lib/community/messages";
import { requireProfile, rpc } from "@/lib/data";
import { pushKey } from "@/lib/push/send";
import { createClient } from "@/lib/supabase/server";
import { getTimeZone } from "@/lib/timezone";
import { InboxList } from "./inbox";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage() {
  if (!communityEnabled()) notFound();
  const me = await requireProfile();
  const key = pushKey();
  const supabase = await createClient();
  const [chats, requests, tz] = await Promise.all([rpc<Chat[]>(supabase, "my_chats", { p_requests: false }), rpc<Chat[]>(supabase, "my_chats", { p_requests: true }), getTimeZone()]);
  return (
    <>
      <PageBar title="Messages" back={<BackButton fallback="/community" />} />
      {key ? <MessageNotificationsOffer userId={me.id} pushKey={key} /> : null}
      <InboxList initial={{ chats, requests }} tz={tz} />
    </>
  );
}
