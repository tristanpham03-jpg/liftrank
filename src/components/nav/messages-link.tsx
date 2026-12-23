"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/cn";
import { usePoll } from "@/lib/community/use-poll";

/** Sent on `window` when a chat has been read here, so the badge doesn't wait for its next look. */
export const MESSAGES_READ = "lr:messages-read";

/** Messages, beside the bell, with how many chats have something new. It looks for itself: a failure only leaves the badge as it was. */
export function MessagesLink({ unread, active }: { unread: number; active: boolean }) {
  const [count, setCount] = useState(unread);
  const look = useCallback(async () => {
    const r = await fetch("/community/messages/data?count=1", { cache: "no-store" });
    if (r.ok) setCount(((await r.json()) as { unread: number }).unread);
  }, []);
  usePoll(look, 60_000);
  useEffect(() => {
    const onRead = () => void look().catch(() => {});
    window.addEventListener(MESSAGES_READ, onRead);
    return () => window.removeEventListener(MESSAGES_READ, onRead);
  }, [look]);
  return (
    <Link
      href="/community/messages"
      aria-label={count > 0 ? `Messages, ${count} unread` : "Messages"}
      aria-current={active ? "page" : undefined}
      className={cn("relative inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/[0.06] hover:text-fg", active ? "bg-white/[0.07] text-fg" : "text-fg-2")}
    >
      <MessageCircle size={20} strokeWidth={1.9} />
      {count > 0 ? (
        <span className="pearl absolute -right-0.5 -top-0.5 h-[18px] min-w-[18px] rounded-full px-1 text-center text-[11px] font-bold leading-[18px] tabular">{count > 99 ? "99+" : count}</span>
      ) : null}
    </Link>
  );
}
