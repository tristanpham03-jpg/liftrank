import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { FormMessage } from "@/components/ui/form";
import { isAppUserAgent } from "@/lib/auth-links";
import { GOOGLE_AUTH_ENABLED } from "@/lib/env";
import { safeNext } from "@/lib/invites";
import { signIn, signInWithGoogle } from "../actions";
import { AuthForm } from "../auth-form";
import { ResendConfirmation } from "../resend-confirmation";

export const metadata: Metadata = { title: "Sign in" };

// Keys come from /auth/confirm (lib/auth-links.ts) and the Google action.
const ERRORS: Record<string, { text: string; tone: "error" | "info"; resend?: boolean }> = {
  link: { text: "That link didn’t work. If you already confirmed your email, sign in. Otherwise, send yourself a new link below.", tone: "error", resend: true },
  expired: { text: "That link has expired or was already used. If you already confirmed your email, sign in. Otherwise, send yourself a new link below.", tone: "error", resend: true },
  confirmed: {
    text: "This link opened in a different browser or app from the one you signed up in, so it couldn’t sign you in here. Your email should now be confirmed: sign in below. If it says it isn’t, send yourself a new link.",
    tone: "info",
    resend: true,
  },
  oauth: { text: "Google sign-in didn’t complete. Try again.", tone: "error" },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const notice = error ? ERRORS[error] : undefined;
  const inApp = isAppUserAgent((await headers()).get("user-agent"));
  return (
    <>
      <h1 className="text-[28px] font-bold tracking-[-0.03em] leading-tight">Sign in</h1>
      <p className="mt-1 mb-7 text-fg-2">Pick up where your rankings left off.</p>
      {notice ? (
        <div className="mb-5">
          <FormMessage tone={notice.tone}>{notice.text}</FormMessage>
        </div>
      ) : null}
      <AuthForm
        mode="signin"
        action={signIn}
        next={safeNext(next)}
        googleAction={GOOGLE_AUTH_ENABLED && !inApp ? signInWithGoogle : undefined}
      />
      {notice?.resend ? (
        <div className="mt-7 border-t border-line pt-6">
          <p className="mb-3 font-semibold">Still need to confirm your email?</p>
          <ResendConfirmation />
        </div>
      ) : null}
      <p className="mt-8 text-fg-2">
        New to SBLift?{" "}
        <Link href="/signup" className="tap font-semibold text-fg underline decoration-white/30 underline-offset-4 hover:decoration-white">
          Create an account
        </Link>
      </p>
    </>
  );
}
