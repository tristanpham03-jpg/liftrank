import type { EmailOtpType } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { classifyLinkFailure, linkFailurePath, RESET_PATH } from "@/lib/auth-links";
import { redirectTo } from "@/lib/redirect";
import { consumePendingInvite, safeNext } from "@/lib/invites";
import { createClient } from "@/lib/supabase/server";

/**
 * Landing point for every emailed link and OAuth redirect.
 * Handles both PKCE (?code=) and token-hash (?token_hash=&type=) links. A failed link goes to a page that says
 * what happened and how to recover (lib/auth-links.ts): sign in, send a new confirmation, or request a new reset.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const next = safeNext(url.searchParams.get("next"));

  // Supabase rejected the link before sending it here (expired, or already used).
  const supabaseError = url.searchParams.get("error_code") ?? (url.searchParams.get("error") ? "failed" : null);
  if (supabaseError) return redirectTo(linkFailurePath(classifyLinkFailure(supabaseError), next));

  const supabase = await createClient();
  let failure: string | null = "failed";
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    failure = error ? (error.code ?? "failed") : null;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    failure = error ? (error.code ?? "failed") : null;
  }
  if (failure) return redirectTo(linkFailurePath(classifyLinkFailure(failure), next));

  if (next !== RESET_PATH) {
    const joined = await consumePendingInvite(supabase);
    if (joined) return redirectTo(`/groups/${joined}?joined=1`);
  }
  return redirectTo(next);
}
