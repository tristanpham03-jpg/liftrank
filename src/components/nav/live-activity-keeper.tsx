"use client";

import { useEffect } from "react";
import { activeSessionId } from "@/app/(app)/training/actions";
import { liveActivityReconcile, liveActivitySessions } from "@/lib/live-activity";

/**
 * iPhone app only: when SBLift opens or comes back to the foreground, a workout Live Activity whose session was
 * saved or discarded elsewhere (the website, another phone) is ended. Asks the server only when an activity exists.
 */
export function LiveActivityKeeper() {
  useEffect(() => {
    let busy = false;
    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        if ((await liveActivitySessions()).length === 0) return;
        liveActivityReconcile(await activeSessionId());
      } catch {
        // Offline or signed out: try again next time the app comes forward.
      } finally {
        busy = false;
      }
    };
    void check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
  return null;
}
