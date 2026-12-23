"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { timeAgo } from "@/components/feed/feed";
import { VerifiedBadge } from "@/components/community/verified";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState, SectionTitle } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import type { Chat, Inbox } from "@/lib/community/messages";
import { usePoll } from "@/lib/community/use-poll";

export function InboxList({ initial, tz }: { initial: Inbox; tz: string }) {
  const [inbox, setInbox] = useState(initial);
  usePoll(
    useCallback(async () => {
      const r = await fetch("/community/messages/data", { cache: "no-store" });
      if (r.ok) setInbox(await r.json());
    }, []),
    15_000,
  );
  const { chats, requests } = inbox;
  if (!chats.length && !requests.length) {
    return (
      <EmptyState
        title="No messages yet"
        body="Open someone’s profile to write to them."
        action={
          <Button asChild size="sm">
            <Link href="/community/people">Find people</Link>
          </Button>
        }
      />
    );
  }
  return (
    <>
      {requests.length ? (
        <section className="mb-7">
          <SectionTitle>Requests</SectionTitle>
          <ChatRows chats={requests} tz={tz} />
        </section>
      ) : null}
      {chats.length ? (
        <section>
          {requests.length ? <SectionTitle>Chats</SectionTitle> : null}
          <ChatRows chats={chats} tz={tz} />
        </section>
      ) : null}
    </>
  );
}

function ChatRows({ chats, tz }: { chats: Chat[]; tz: string }) {
  return (
    <ul className="glass divide-y divide-white/[0.06] overflow-hidden rounded-[var(--radius-panel)]">
      {chats.map((c) => {
        const name = c.person.display_name || c.person.username;
        const words = c.last ? (c.last.body ?? "Message removed") : "";
        return (
          <li key={c.id} data-testid="chat">
            <Link href={`/community/messages/${c.person.username}`} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={name} seed={c.person.id} path={c.person.avatar_path} size={48} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className={cn("truncate text-[15px]", c.unread ? "font-bold" : "font-semibold")}>{name}</span>
                    <VerifiedBadge id={c.person.id} />
                  </span>
                  <span className="shrink-0 text-[13px] text-fg-3">{timeAgo(c.last_at, tz)}</span>
                </span>
                <span className={cn("mt-0.5 flex items-center gap-2 text-sm", c.unread ? "font-medium text-fg" : "text-fg-2")}>
                  <span className="min-w-0 flex-1 truncate">
                    {c.last?.mine ? "You: " : ""}
                    {words}
                  </span>
                  {c.unread ? (
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent">
                      <span className="sr-only">Unread</span>
                    </span>
                  ) : null}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
