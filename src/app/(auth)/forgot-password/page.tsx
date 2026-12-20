import type { Metadata } from "next";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Reset password" };

// Keys come from /auth/confirm when a reset link fails (lib/auth-links.ts).
const NOTICES: Record<string, string> = {
  expired: "That reset link has expired or was already used. Request a new one below.",
  browser:
    "That reset link opened in a different browser or app from the one where it was requested, so it can’t be finished here. Request a new one below, then open the newest email the same way.",
  link: "That reset link didn’t work. Request a new one below.",
};

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <ForgotPasswordForm notice={error ? NOTICES[error] : undefined} />;
}
