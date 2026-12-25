"use client";

import Link from "next/link";
import { useState } from "react";
import { X } from "lucide-react";
import { hideFirstPostCard } from "@/app/(app)/community/actions";
import { InviteFriends } from "@/app/(app)/friends/invite-friends";
import { Button } from "@/components/ui/button";
import { FIRST_POST_QUESTION } from "@/lib/community/first-post";
import { EmptySheet, Sheet } from "./post-card";

/** On top of the Community feed until your first post, or until you close it (remembered on this device). */
export function FirstPostCard() {
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return (
    <Sheet className="mb-3">
      <section aria-label="Your first post" data-testid="first-post" className="p-4">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-[17px] font-semibold leading-snug">{FIRST_POST_QUESTION}</p>
          <button
            type="button"
            aria-label="Hide"
            className="-mr-3 -mt-3 flex h-11 w-11 shrink-0 items-center justify-center text-fg-3 hover:text-fg-2"
            onClick={() => {
              setClosed(true);
              void hideFirstPostCard().catch(() => {});
            }}
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        <Button asChild className="mt-3">
          <Link href="/community/new?first=1">Write your first post</Link>
        </Button>
      </section>
    </Sheet>
  );
}

/** Nobody has posted yet: one way to start it off, one way to bring people. */
export function EmptyCommunity() {
  return (
    <>
      <EmptySheet
        title="Be the first to post"
        body={FIRST_POST_QUESTION}
        action={
          <Button asChild>
            <Link href="/community/new?first=1">Write a post</Link>
          </Button>
        }
      />
      <div className="mt-4">
        <InviteFriends variant="secondary" />
      </div>
    </>
  );
}
