"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError, FormMessage, Input, Label } from "@/components/ui/form";
import { resendConfirmation } from "./actions";

/**
 * "Send a new confirmation link": the recovery path for an expired or lost sign-up email, or for a sign-in
 * refused because the email isn't confirmed yet. With a known email it's one button; otherwise it asks for it.
 */
export function ResendConfirmation({ email, label = "Send a new confirmation link" }: { email?: string; label?: string }) {
  const [state, action, pending] = useActionState(resendConfirmation, {});
  if (state.message) return <FormMessage tone="success">{state.message}</FormMessage>;
  const known = email?.trim();
  return (
    <form action={action} className="space-y-3" noValidate data-testid="resend-confirmation">
      {known ? (
        <input type="hidden" name="email" value={known} />
      ) : (
        <div>
          <Label htmlFor="resend-email">Email you signed up with</Label>
          <Input
            id="resend-email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            defaultValue={state.email}
            required
            aria-invalid={Boolean(state.fieldErrors?.email)}
            aria-describedby="resend-email-error"
          />
          <FieldError id="resend-email-error">{state.fieldErrors?.email}</FieldError>
        </div>
      )}
      <FormMessage>{state.error}</FormMessage>
      <Button type="submit" variant="secondary" size="lg" block disabled={pending}>
        {pending ? "Sending…" : label}
      </Button>
    </form>
  );
}
