import { expect, test } from "@playwright/test";

/**
 * Flow AC: emailed links that can't sign someone in land on a page that says why and what to do next.
 * Creates no accounts and sends nothing: a PKCE code with no verifier in this browser fails before any request
 * to Supabase, and an `error_code` link is decided by the route alone. The resend form is shown, not submitted.
 */
test("Flow AC: expired, reused and other-browser links recover cleanly", async ({ page }) => {
  // Sign-up link opened in another browser or app (iPhone Mail → Safari): the email is confirmed; sign in here.
  await page.goto("/auth/confirm?code=00000000-0000-0000-0000-000000000000&next=/onboarding");
  await expect(page).toHaveURL(/\/login\?error=confirmed$/);
  await expect(page.getByText(/opened in a different browser or app/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send a new confirmation link" })).toBeVisible();

  // Expired or already-used sign-up link (Supabase redirects with error_code=otp_expired).
  await page.goto("/auth/confirm?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&next=%2Fonboarding");
  await expect(page).toHaveURL(/\/login\?error=expired$/);
  await expect(page.getByText(/expired or was already used/)).toBeVisible();
  await expect(page.getByLabel("Email you signed up with")).toBeVisible();

  // Reset link opened in another browser: request a new one from here.
  await page.goto("/auth/confirm?code=00000000-0000-0000-0000-000000000000&next=/reset-password");
  await expect(page).toHaveURL(/\/forgot-password\?error=browser$/);
  await expect(page.getByText(/different browser or app from the one where it was requested/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();

  // Expired reset link.
  await page.goto("/auth/confirm?error=access_denied&error_code=otp_expired&next=/reset-password");
  await expect(page).toHaveURL(/\/forgot-password\?error=expired$/);
  await expect(page.getByText(/reset link has expired or was already used/)).toBeVisible();

  // The new-password page without a reset session explains itself instead of showing a form that can only fail.
  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { name: "Reset link needed" })).toBeVisible();
  await page.getByRole("link", { name: "Request a new link" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);

  // A link with nothing usable at all.
  await page.goto("/auth/confirm?next=/onboarding");
  await expect(page).toHaveURL(/\/login\?error=link$/);
});

test("Flow AC: the iPhone app never offers Google sign-in", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 SBLiftApp/0.1" });
  const page = await context.newPage();
  for (const path of ["/login", "/signup"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
  }
  await context.close();
});
