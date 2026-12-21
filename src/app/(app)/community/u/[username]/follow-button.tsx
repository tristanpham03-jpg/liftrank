"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { followAction } from "../../actions";

export function FollowButton({ username, following }: { username: string; following: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="shrink-0 text-right">
      <Button
        size="sm"
        variant={following ? "secondary" : "primary"}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await followAction(username, !following);
            if (!r.ok) setError(r.error);
            else router.refresh();
          })
        }
      >
        {following ? "Following" : "Follow"}
      </Button>
      {error ? <p className="mt-1 max-w-[160px] text-xs text-danger">{error}</p> : null}
    </div>
  );
}
