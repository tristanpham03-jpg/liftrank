/**
 * Where an emailed auth link (sign-up confirmation or password reset) sends someone when it can't sign them in.
 *
 * - "expired": Supabase says the link is invalid or expired (`error_code=otp_expired`), which is also what a
 *   second click on an already-used link gives. Supabase answers before our server sees a code.
 * - "other-browser": the link carried a PKCE code, but this browser holds no code verifier, so the link was opened
 *   somewhere other than where it was requested (iPhone Mail opens Safari, not the SBLift app; the Gmail app opens
 *   its own browser). For a sign-up link the email is still confirmed: Supabase confirms it before handing out the
 *   code. A reset link can't be finished here at all.
 * - "failed": anything else (a mismatched verifier, a cancelled Google sign-in, a malformed link).
 */
export type LinkFailure = "expired" | "other-browser" | "failed";

export const RESET_PATH = "/reset-password";

/** Classifies a failed link from Supabase's `error_code` query parameter or the auth error's `code`. */
export function classifyLinkFailure(code: string | null | undefined): LinkFailure {
  if (code === "otp_expired") return "expired";
  if (code === "pkce_code_verifier_not_found") return "other-browser";
  return "failed";
}

/** The page to land on, with an `error` key the login or forgot-password page explains. */
export function linkFailurePath(failure: LinkFailure, next: string): string {
  const reset = next === RESET_PATH;
  if (failure === "expired") return reset ? "/forgot-password?error=expired" : "/login?error=expired";
  if (failure === "other-browser") return reset ? "/forgot-password?error=browser" : "/login?error=confirmed";
  return reset ? "/forgot-password?error=link" : "/login?error=link";
}

/** The iPhone app (ios-app/) appends "SBLiftApp/<version>" to its WebView user agent. */
export function isAppUserAgent(userAgent: string | null | undefined): boolean {
  return Boolean(userAgent?.includes("SBLiftApp/"));
}
