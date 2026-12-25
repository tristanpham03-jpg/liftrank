"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Share2, UserPlus } from "lucide-react";
import { trackClientEvent } from "@/app/(app)/track-action";
import { createFriendInvite } from "@/app/(app)/social-actions";
import { SwapIcon } from "@/components/ui/motion";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { isNativeApp, nativeShare } from "@/lib/native";

/**
 * Makes a personal invite link, then offers Share (native sheet where
 * supported) and Copy. Creating the link and opening the share sheet are two
 * taps, because iPhone Safari only allows sharing directly from a tap.
 */
export function InviteFriends({ variant = "primary" }: { variant?: "primary" | "secondary" } = {}) {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const canShare = isNativeApp() || (typeof navigator !== "undefined" && typeof navigator.share === "function");

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn’t copy. Press and hold the link to copy it.");
    }
  }

  if (!url) {
    return (
      <div>
        <Button
          size="lg"
          variant={variant}
          block
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await createFriendInvite();
              if (!res.ok) return setError(res.error);
              setUrl(res.data.url);
            })
          }
        >
          <UserPlus size={18} aria-hidden />
          {pending ? "Making your link…" : "Invite friends"}
        </Button>
        <FormMessage>{error}</FormMessage>
      </div>
    );
  }
  return (
    <div className="space-y-2" data-testid="invite-link">
      <p className="truncate rounded-[12px] bg-white/[0.05] px-3 py-2.5 text-sm text-fg-2 select-all" title={url}>
        {url}
      </p>
      <div className="flex gap-2">
        {canShare ? (
          <Button
            className="flex-1"
            onClick={async () => {
              void trackClientEvent("friend_invite_shared");
              const share = { title: "SBLift", text: "I’m on SBLift. Join me and let’s train together.", url };
              const inApp = await nativeShare(share);
              if (inApp === "shared" || inApp === "cancelled") return;
              if (inApp === "failed") return void copy(url);
              try {
                await navigator.share(share);
              } catch (e) {
                if (!(e instanceof DOMException && e.name === "AbortError")) void copy(url);
              }
            }}
          >
            <Share2 size={17} aria-hidden />
            Share
          </Button>
        ) : null}
        <Button variant="secondary" className={canShare ? "" : "flex-1"} onClick={() => copy(url)}>
          <SwapIcon on={copied} off={<Copy size={17} />} onIcon={<Check size={17} className="text-success" />} />
          <span key={String(copied)} className={copied ? "animate-rise" : undefined}>{copied ? "Copied" : "Copy link"}</span>
        </Button>
      </div>
      <p className="text-xs text-fg-3">Anyone with this link can choose to add you as a friend for 30 days.</p>
      <FormMessage>{error}</FormMessage>
    </div>
  );
}
