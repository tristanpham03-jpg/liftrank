"use client";

import { usePathname } from "next/navigation";
import { Logo } from "@/components/nav/logo";
import { ShellSkeleton } from "@/components/ui/skeleton";

const APP = ["/home", "/progress", "/leaderboards", "/lift", "/lifts", "/profile", "/u", "/groups", "/friends", "/notifications", "/settings", "/activity", "/moderation", "/training", "/community"];

/**
 * Startup only: shown while a fresh page load waits for the signed-in shell
 * (profile, notifications) and the page's data. Streams immediately, no timer
 * or minimum duration. App pages get the shell (header, tab bar) with the
 * coming page's shape, so the real page lands in place; other pages (sign-in,
 * landing) get the logo. Tab-to-tab navigation uses the in-page skeletons, and
 * cached pages never show this.
 */
export default function AppLoading() {
  const pathname = usePathname();
  const app = APP.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!app) {
    return (
      <div aria-busy="true" aria-label="Loading SBLift" className="fixed inset-0 flex flex-col items-center justify-center gap-5 bg-bg">
        <Logo size={30} />
        <span aria-hidden className="relative h-[3px] w-16 overflow-hidden rounded-full bg-white/[0.08]">
          <span className="absolute inset-y-0 left-0 w-1/3 animate-[sblift-load_1.1s_ease-in-out_infinite] rounded-full bg-white/50" />
        </span>
      </div>
    );
  }
  return <ShellSkeleton pathname={pathname} />;
}
