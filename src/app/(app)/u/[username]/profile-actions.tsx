"use client";

import { useOptimistic, useState, useTransition } from "react";
import { cancelFriendRequest, respondFriendRequest, sendFriendRequest, unblockUser } from "@/app/(app)/social-actions";
import { Check } from "lucide-react";
import { FriendMenu } from "@/app/(app)/friends/friends-client";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import type { Relationship } from "@/lib/types";

export function ProfileActions({
  userId,
  username,
  relationship,
  friendshipId,
  beside = false,
  menu = true,
}: {
  userId: string;
  username: string;
  relationship: Relationship;
  friendshipId: string | null;
  /** Sits next to Follow, so it's the quieter button. */
  beside?: boolean;
  /** Off where the page already has the "…" menu (Community on: in its top bar). */
  menu?: boolean;
}) {
  // The button changes the moment you tap; the server's answer (a refreshed page) confirms it, or it changes back.
  const [shown, show] = useOptimistic(relationship);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (next: Relationship, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    start(async () => {
      show(next);
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Something went wrong.");
    });
  };

  return (
    <div className={beside ? cn("min-w-0 flex-1 space-y-3", relationship === "incoming" && "basis-full") : "space-y-3"}>
      <div className={cn("flex flex-wrap gap-2", beside && "[&>*]:flex-1 [&>*]:justify-center")}>
        {shown === "none" ? (
          <Button variant={beside ? "secondary" : "primary"} onClick={() => run("outgoing", () => sendFriendRequest(userId))}>
            Add friend
          </Button>
        ) : null}
        {shown === "incoming" && friendshipId ? (
          <>
            <Button onClick={() => run("friends", () => respondFriendRequest(friendshipId, true))}>
              Accept friend request
            </Button>
            <Button variant="ghost" onClick={() => run("none", () => respondFriendRequest(friendshipId, false))}>
              Decline
            </Button>
          </>
        ) : null}
        {shown === "outgoing" ? (
          <Button variant="secondary" disabled={!friendshipId || pending} onClick={() => friendshipId && run("none", () => cancelFriendRequest(friendshipId))}>
            Cancel request
          </Button>
        ) : null}
        {shown === "friends" ? (
          <span className="inline-flex h-11 animate-rise items-center gap-1.5 rounded-[var(--radius-control)] border border-white/10 px-4 text-[15px] font-semibold text-fg-2">
            <Check size={16} className="text-success" aria-hidden />
            Friends
          </span>
        ) : null}
        {shown === "blocked" ? (
          <Button variant="secondary" onClick={() => run("none", () => unblockUser(userId))}>
            Unblock
          </Button>
        ) : !menu ? null : (
          <FriendMenu userId={userId} username={username} isFriend={shown === "friends"} />
        )}
      </div>
      <FormMessage>{error}</FormMessage>
    </div>
  );
}
