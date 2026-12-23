/**
 * Community is off unless COMMUNITY_ENABLED=1 (server-only; set on staging previews, never on production until
 * approved). With it off, no Community route, tab or action exists and the app behaves exactly as before.
 *
 * COMMUNITY_FIXTURES=1 swaps the database for made-up, in-memory development data (clearly labelled on every
 * screen). It's refused on a Vercel production deployment even if set.
 */
export function communityEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.COMMUNITY_ENABLED === "1";
}

/**
 * The redesign (icy header, raised cards, docked tab bar). Always on with Community; NEW_LOOK=1 turns it on without
 * it, so the look can be live while Community (which needs its database tables) isn't.
 */
export function newLook(env: Record<string, string | undefined> = process.env): boolean {
  return communityEnabled(env) || env.NEW_LOOK === "1";
}

export function communityFixtures(env: Record<string, string | undefined> = process.env): boolean {
  return communityEnabled(env) && env.COMMUNITY_FIXTURES === "1" && env.VERCEL_ENV !== "production";
}

/** Someone's profile. Development fixtures' made-up people only have the old posts page. */
export const personHref = (username: string) => (communityFixtures() ? `/community/u/${username}` : `/u/${username}`);
