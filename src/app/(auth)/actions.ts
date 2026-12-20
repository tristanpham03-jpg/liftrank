"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAppUserAgent } from "@/lib/auth-links";
import { SITE_URL, GOOGLE_AUTH_ENABLED } from "@/lib/env";
import { consumePendingInvite, pendingFriendInvitePath, safeNext } from "@/lib/invites";
import { HOME_PATH } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";
import { throttleCheck, throttleRecord, waitMessage } from "@/lib/auth-throttle";
import { emailSchema, fieldErrors, passwordSchema, signInSchema, signUpSchema } from "@/lib/validation";

export type AuthState = {
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
  email?: string;
  /** Sign-in refused because the email isn't confirmed yet: offer to send a new link. */
  unconfirmed?: boolean;
};

const CONFIRM_REDIRECT = () => `${SITE_URL}/auth/confirm?next=/onboarding`;

/** Is this request from the SBLift iPhone app? Its emailed links open in a browser (Safari, or the Gmail app's own), not in the app. */
async function fromApp(): Promise<boolean> {
  return isAppUserAgent((await headers()).get("user-agent"));
}

const GENERIC = "Something went wrong. Try again.";

function authMessage(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes("invalid login credentials")) return "That email and password don't match.";
  if (m.includes("email not confirmed")) return "Confirm your email first. Check your inbox for the link.";
  if (m.includes("already registered") || m.includes("already been registered")) return "That email already has an account. Sign in instead.";
  if (m.includes("rate limit") || m.includes("too many") || m.includes("for security purposes")) return "Too many attempts. Wait a minute and try again.";
  if (m.includes("auth session missing") || m.includes("session_not_found")) return "This reset link has expired. Request a new one.";
  if (m.includes("password")) return raw;
  return GENERIC;
}

/**
 * Server-side log of an auth failure, for Vercel's logs. Never includes the
 * email address. Users still see the same neutral message, so this reveals
 * nothing about which emails have accounts.
 */
function logAuthError(step: string, error: { status?: number; code?: string; message: string }) {
  console.error(`[auth] ${step} failed`, { status: error.status, code: error.code, message: error.message });
}

export async function signUp(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signUpSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), email };
  const gate = await throttleCheck("signup");
  if (!gate.allowed) return { error: waitMessage(gate.retryAfterS), email };
  await throttleRecord("signup", null, true);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { emailRedirectTo: CONFIRM_REDIRECT() },
  });
  if (error) {
    const message = authMessage(error.message);
    if (message === GENERIC) logAuthError("sign-up", error);
    return { error: message, email };
  }
  // Supabase returns a user with no identities when the email is already taken (enumeration protection).
  if (data.user && data.user.identities?.length === 0) {
    return { error: "That email already has an account. Sign in instead.", email };
  }
  if (data.session) redirect("/onboarding");
  const message = (await fromApp())
    ? `We sent a confirmation link to ${parsed.data.email}. Tap it on this iPhone: it opens in your browser and confirms your email. Then come back to SBLift and sign in.`
    : `We sent a confirmation link to ${parsed.data.email}. Open it on this device, in this browser, to continue.`;
  return { message, email };
}

export async function signIn(_: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "");
  const parsed = signInSchema.safeParse({ email, password: formData.get("password") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), email };

  const gate = await throttleCheck("signin", parsed.data.email);
  if (!gate.allowed) return { error: waitMessage(gate.retryAfterS), email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // Wrong passwords count toward the limit; a success clears this email's failures.
  await throttleRecord("signin", parsed.data.email, !error);
  if (error) {
    const message = authMessage(error.message);
    if (message === GENERIC) logAuthError("sign-in", error);
    const unconfirmed = error.code === "email_not_confirmed" || error.message.toLowerCase().includes("email not confirmed");
    return { error: message, email, unconfirmed };
  }

  const joined = await consumePendingInvite(supabase);
  if (joined) redirect(`/groups/${joined}?joined=1`);
  const friendInvite = await pendingFriendInvitePath();
  if (friendInvite) redirect(friendInvite);
  redirect(safeNext(String(formData.get("next") ?? "")));
}

/**
 * Sends a new sign-up confirmation link. Same answer whether or not the email has an unconfirmed account,
 * so it reveals nothing about which emails are registered. Counts toward the per-IP sign-up limit, and
 * Supabase adds its own per-email cooldown. Only the newest link works afterwards (it replaces this browser's
 * PKCE verifier), which the message says.
 */
export async function resendConfirmation(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { fieldErrors: { email: parsed.error.issues[0].message }, email, unconfirmed: true };
  const gate = await throttleCheck("signup");
  if (!gate.allowed) return { error: waitMessage(gate.retryAfterS), email, unconfirmed: true };
  await throttleRecord("signup", null, true);

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: "signup", email: parsed.data, options: { emailRedirectTo: CONFIRM_REDIRECT() } });
  if (error) {
    const message = authMessage(error.message);
    if (message !== GENERIC) return { error: message, email, unconfirmed: true };
    logAuthError("resend confirmation", error);
  }
  const where = (await fromApp())
    ? "Tap the newest email on this iPhone: it opens in your browser and confirms your email. Then come back to SBLift and sign in."
    : "Open the newest email in this browser; older links stop working.";
  return { message: `If ${parsed.data} is waiting to be confirmed, a new link is on its way. ${where}`, email };
}

export async function signInWithGoogle(formData: FormData) {
  // Google refuses sign-in inside app web views, and the app's links can't return to it: browsers only.
  if (!GOOGLE_AUTH_ENABLED || (await fromApp())) redirect("/login");
  const next = safeNext(String(formData.get("next") ?? ""));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${SITE_URL}/auth/confirm?next=${encodeURIComponent(next)}` },
  });
  if (error) logAuthError("Google sign-in", error);
  if (error || !data.url) redirect("/login?error=oauth");
  redirect(data.url);
}

export async function requestPasswordReset(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { fieldErrors: { email: parsed.error.issues[0].message } };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${SITE_URL}/auth/confirm?next=/reset-password`,
  });
  if (error) logAuthError("password reset", error);
  // Same response whether or not the account exists.
  const where = (await fromApp())
    ? "The link opens in your browser. If it says it can't finish there, request a new link from that page and open the newest email. Once your password is set, come back to SBLift and sign in."
    : "Open it in this browser.";
  return { message: `If ${parsed.data} has an account, a reset link is on its way. ${where}` };
}

export async function updatePassword(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = passwordSchema.safeParse(formData.get("password"));
  if (!parsed.success) return { fieldErrors: { password: parsed.error.issues[0].message } };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: authMessage(error.message) };
  redirect(HOME_PATH);
}
