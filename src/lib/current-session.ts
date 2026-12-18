"use client";

import { useSyncExternalStore } from "react";

/**
 * The workout in progress, for the floating "current session" pill shown on every other page.
 * Seeded from the server (app layout) and kept current by the workout screen, which updates it as
 * sets are done and clears it when the session is saved or discarded. Client-only memory.
 */
export type CurrentSession = { id: string; name: string; startedAt: number; setsDone?: number; setsTotal?: number };

let current: CurrentSession | null = null;
let seededFrom: string | null | undefined; // the server value last applied (undefined: never)
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function setCurrentSession(next: CurrentSession | null) {
  const same =
    next === current ||
    (next && current && next.id === current.id && next.name === current.name && next.startedAt === current.startedAt && next.setsDone === current.setsDone && next.setsTotal === current.setsTotal);
  if (same) return;
  current = next;
  emit();
}

/** What the server saw on this render. Applied only when it changes, so it never overwrites newer progress from the workout screen. */
export function seedCurrentSession(server: CurrentSession | null) {
  const key = server ? `${server.id}|${server.name}|${server.startedAt}` : null;
  if (key === seededFrom) return;
  seededFrom = key;
  if (!server) return setCurrentSession(null);
  if (current?.id === server.id) return; // already known, possibly with newer progress
  setCurrentSession(server);
}

export function useCurrentSession(): CurrentSession | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}
