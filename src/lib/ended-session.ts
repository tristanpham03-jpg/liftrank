import { isAuthApiError, isAuthSessionMissingError } from "@supabase/supabase-js";

/**
 * A deleted account's access token stays valid until it expires (up to an hour), so a device can look signed in
 * with no account behind it. Pages that find no profile send it to ENDED_LOGIN_PATH; there the proxy asks Auth and
 * clears the session only when the answer is definite. The marker alone never signs anyone out.
 */
export const ENDED_PARAM = "ended";
export const ENDED_LOGIN_PATH = `/login?${ENDED_PARAM}=1`;

/** True only when Auth says this account or session no longer exists; false for outages, rate limits and anything unclear. */
export function sessionIsDead(error: unknown): boolean {
  return isAuthSessionMissingError(error) || (isAuthApiError(error) && error.code === "user_not_found");
}
