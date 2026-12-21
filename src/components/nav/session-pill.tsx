"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { activeSessionId } from "@/app/(app)/training/actions";
import { seedCurrentSession, setCurrentSession, useCurrentSession, type CurrentSession } from "@/lib/current-session";

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/**
 * The workout in progress, floating above the tab bar on every page but the workout itself: tap to go back.
 * Seeded by the server (app layout); the workout screen keeps it current and clears it on save or discard.
 */
export function SessionPill({ server }: { server: CurrentSession | null }) {
  const pathname = usePathname();
  const session = useCurrentSession();
  const key = server ? `${server.id}|${server.name}|${server.startedAt}` : "";
  useEffect(() => {
    seedCurrentSession(server);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-seed only when the server's answer changes
  }, [key]);

  // Saved or discarded on another device: drop the pill when the app comes back to the foreground.
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        if ((await activeSessionId()) === null) setCurrentSession(null);
      } catch {
        // Offline: keep what we have.
      }
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);

  const [now, setNow] = useState(() => Date.now());
  const shown = Boolean(session) && pathname !== "/training";
  useEffect(() => {
    if (!shown) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0); // the clock may be from before this session started
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [shown]);

  if (!session || !shown) return null;
  const sets = session.setsTotal ? `${session.setsDone ?? 0}/${session.setsTotal} sets` : null;
  return (
    <div className="session-pill pointer-events-none fixed inset-x-3 bottom-[calc(var(--nav-height)+18px+var(--safe-bottom))] z-30 flex justify-center md:inset-x-auto md:bottom-6 md:right-6">
      <Link
        href="/training"
        aria-label={`Resume ${session.name} workout, ${clock(now - session.startedAt)} so far${sets ? `, ${sets}` : ""}`}
        data-testid="session-pill"
        className="animate-rise pointer-events-auto flex h-12 w-full max-w-[420px] items-center gap-3 rounded-full border border-white/10 bg-menu/95 pl-4 pr-2 shadow-lg backdrop-blur-xl active:scale-[0.98] transition-transform md:w-auto"
      >
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
          <span className="session-live absolute inset-0 rounded-full bg-success" />
          <span className="relative h-2.5 w-2.5 rounded-full bg-success" />
        </span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-fg">{session.name}</span>
        <span className="shrink-0 text-[14px] font-semibold tabular text-fg-2">
          {clock(now - session.startedAt)}
          {sets ? <span className="ml-2 text-[13px] font-medium text-fg-3">{sets}</span> : null}
        </span>
        <span className="flex h-9 shrink-0 items-center gap-0.5 rounded-full bg-accent-fill pl-3 pr-2 text-[14px] font-semibold text-accent-ink">
          Resume
          <ChevronRight size={16} aria-hidden />
        </span>
      </Link>
    </div>
  );
}
