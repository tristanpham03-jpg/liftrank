"use client";

import { Check } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { markNotificationsRead, respondFriendRequest } from "@/app/(app)/social-actions";
import { Button } from "@/components/ui/button";

export function MarkAllRead() {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => void (await markNotificationsRead()))}>
      Mark all read
    </Button>
  );
}

export function FriendRequestActions({ friendshipId }: { friendshipId: string }) {
  const [outcome, setOutcome] = useOptimistic<string | null>(null);
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (accept: boolean) =>
    start(async () => {
      setError(null);
      setOutcome(accept ? "You're now friends" : "Declined");
      const res = await respondFriendRequest(friendshipId, accept);
      if (!res.ok) setError(res.error ?? "Something went wrong. Try again.");
    });
  if (outcome)
    return (
      <p className="mt-2 inline-flex animate-rise items-center gap-1.5 text-sm text-fg-2" role="status">
        {outcome !== "Declined" ? <Check size={15} className="text-success" aria-hidden /> : null}
        {outcome}
      </p>
    );
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={() => go(true)}>
        Accept
      </Button>
      <Button size="sm" variant="ghost" onClick={() => go(false)}>
        Decline
      </Button>
      {error ? <span className="basis-full text-[12px] text-danger" role="alert">{error}</span> : null}
    </div>
  );
}
