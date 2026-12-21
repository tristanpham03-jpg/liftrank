import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { createClient } from "@/lib/supabase/server";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = { title: "Choose a new password" };

/**
 * Reached from a reset link through /auth/confirm, which signs the person in for this browser. Without that
 * session the form could only fail, so say what happened and offer a new link instead.
 */
export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.sub) return <ResetPasswordForm />;
  return (
    <>
      <h1 className="text-[28px] font-bold tracking-[-0.03em] leading-tight">Reset link needed</h1>
      <p className="mt-1 mb-7 text-fg-2">This page only works right after opening a reset link.</p>
      <FormMessage tone="info">
        Your reset link has expired, was already used, or opened in a different browser. Request a new one, then open the newest email in this browser.
      </FormMessage>
      <Button asChild size="lg" block className="mt-5">
        <Link href="/forgot-password">Request a new link</Link>
      </Button>
      <p className="mt-8 text-fg-2">
        <Link href="/login" className="text-fg underline decoration-white/30 underline-offset-4 hover:decoration-white">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
