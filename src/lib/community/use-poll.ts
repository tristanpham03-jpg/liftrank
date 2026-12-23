"use client";

import { useEffect, useRef } from "react";

/** Runs now, every `ms` while the page is on screen, and again on coming back to it. Never two at once. */
export function usePoll(fn: () => Promise<void>, ms: number) {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  }, [fn]);
  useEffect(() => {
    let busy = false;
    const run = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        await latest.current();
      } catch {
        // Offline or a hiccup: what's shown stays, and the next turn tries again.
      } finally {
        busy = false;
      }
    };
    const onVisible = () => void run();
    void run();
    const t = setInterval(run, ms);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [ms]);
}
