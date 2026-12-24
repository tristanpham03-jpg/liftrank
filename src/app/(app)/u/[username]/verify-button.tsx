"use client";

import { useState, useTransition } from "react";
import { setVerifiedAction } from "@/app/(app)/community/actions";
import { useVerified } from "@/components/community/verified";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { FormMessage } from "@/components/ui/form";

/** Moderators only (the database checks again). */
export function VerifyButton({ userId, username }: { userId: string; username: string }) {
  const on = useVerified(userId);
  const [dialog, ask] = useConfirm();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      {dialog}
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={async () => {
          const ok = await ask(
            on
              ? { title: `Remove @${username}’s badge?`, body: "They aren’t told.", confirm: "Remove badge", danger: true }
              : { title: `Verify @${username}?`, body: "Only if you’re sure this is really them. The badge goes away if they change their name or username.", confirm: "Give badge" },
          );
          if (ok !== true) return;
          start(async () => {
            setError(null);
            const r = await setVerifiedAction(userId, !on);
            if (!r.ok) setError(r.error);
          });
        }}
      >
        {on ? "Remove verified badge" : "Give verified badge"}
      </Button>
      <FormMessage>{error}</FormMessage>
    </div>
  );
}
