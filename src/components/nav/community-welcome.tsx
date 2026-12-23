"use client";

import { AlertDialog } from "radix-ui";
import { HeartHandshake, ImageOff } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

/** Once per device. tests/e2e seeds it (playwright.config.ts), except Flow AK. */
export const WELCOME_KEY = "sblift:community-welcome";

const noSubscribe = () => () => {};
function notSeen() {
  try {
    return localStorage.getItem(WELCOME_KEY) === null;
  } catch {
    return false; // storage blocked: it could never be remembered, so don't show it on every visit
  }
}

/** What this community is about, the first time someone opens the app. It asks; it can't stop anyone taking a screenshot, so it never says so. */
export function CommunityWelcome({ workout }: { workout: boolean }) {
  const fresh = useSyncExternalStore(noSubscribe, notSeen, () => false);
  // Opened the app mid-workout: it waits for the next opening, rather than appearing the moment the workout is saved.
  const [closed, setClosed] = useState(workout);
  const close = () => {
    try {
      localStorage.setItem(WELCOME_KEY, "1");
    } catch {}
    setClosed(true);
  };
  return (
    <AlertDialog.Root open={fresh && !closed} onOpenChange={(open) => (open ? null : close())}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-scrim/60 backdrop-blur-[2px]" />
        <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-[380px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[22px] border border-white/10 bg-sheet/95 p-6 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] backdrop-blur-2xl outline-none">
          <AlertDialog.Title className="text-balance text-[24px] font-bold leading-tight tracking-[-0.02em]">We’re here to lift each other up</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <ul className="mt-5 flex flex-col gap-4 text-[16px] leading-snug text-fg">
              <li className="flex gap-3.5">
                <HeartHandshake size={24} strokeWidth={1.8} aria-hidden className="shrink-0 text-accent" />
                Cheer people on, and keep feedback kind and useful.
              </li>
              <li className="flex gap-3.5">
                <ImageOff size={24} strokeWidth={1.8} aria-hidden className="shrink-0 text-accent" />
                Posting your physique takes courage. Please don’t screenshot or share anyone else’s photos.
              </li>
            </ul>
          </AlertDialog.Description>
          <AlertDialog.Action asChild>
            <Button block className="mt-6">
              I’m in
            </Button>
          </AlertDialog.Action>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
