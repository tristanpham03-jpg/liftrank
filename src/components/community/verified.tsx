"use client";

import { createContext, useContext } from "react";

const Verified = createContext<readonly string[]>([]);

/** The ids of everyone with the badge, loaded once by the app's layout. A short list by design (moderators give it). */
export function VerifiedProvider({ ids, children }: { ids: string[]; children: React.ReactNode }) {
  return <Verified.Provider value={ids}>{children}</Verified.Provider>;
}

export function useVerified(id: string | undefined) {
  const ids = useContext(Verified);
  return id !== undefined && ids.includes(id);
}

/**
 * Beside a verified person's name, outside anything that truncates. Not on leaderboards: the tick there means the lift
 * was verified (lifts/verification-badge.tsx), so this is a solid disc instead of an outline.
 */
export function VerifiedBadge({ id, size = 16 }: { id: string | undefined; size?: number }) {
  if (!useVerified(id)) return null;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" role="img" aria-label="Verified account" className="shrink-0">
      <circle cx="8" cy="8" r="8" className="fill-accent" />
      <path d="M4.6 8.3l2.3 2.3 4.5-4.8" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="stroke-bg" />
    </svg>
  );
}
