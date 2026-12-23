import { expect, test, type Page } from "@playwright/test";
import { createConfirmedAndSignIn, emailOf, hostedAdmin, signUp, username } from "./helpers";

/**
 * Flow AJ: a device still signed in to an account that was deleted elsewhere. Its access token stays valid for up
 * to an hour, so the app used to bounce between /login ("signed in, go Home") and Home ("no profile, go sign in").
 */
const authCookies = async (page: Page) => (await page.context().cookies()).filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));

async function deleteElsewhere(name: string) {
  const admin = hostedAdmin()!;
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (error) throw new Error(error.message);
  const user = data.users.find((u) => u.email === emailOf(name));
  if (!user) throw new Error(`${name} not found`);
  const { error: failed } = await admin.auth.admin.deleteUser(user.id);
  if (failed) throw new Error(failed.message);
}

async function expectWorkingSignIn(page: Page) {
  await expect(page).toHaveURL(/\/login(\?|$)/);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  expect(await authCookies(page)).toHaveLength(0);
  // Settled, not caught between two redirects.
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/login(\?|$)/);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
}

test.beforeEach(() => {
  test.skip(!hostedAdmin(), "Needs hosted Supabase (scripts/e2e-staging.sh)");
});

for (const path of ["/login", "/progress", "/"]) {
  test(`Flow AJ: account deleted elsewhere, opening ${path} settles on a working sign-in page`, async ({ page }) => {
    const name = username(`dead${path.length}`);
    await signUp(page, name);
    expect((await authCookies(page)).length).toBeGreaterThan(0);
    await deleteElsewhere(name);

    await page.goto(path).catch(() => {}); // a redirect loop may abort the load; the checks below decide
    await expectWorkingSignIn(page);

    if (path === "/login") {
      // The same device can sign in to another account straight away.
      await createConfirmedAndSignIn(page, username("deadn"));
      await expect(page).toHaveURL(/\/onboarding/);
      expect((await authCookies(page)).length).toBeGreaterThan(0);
    }
  });
}

test("Flow AJ: deleted before choosing a username, onboarding also leads to sign-in", async ({ page }) => {
  const name = username("deado");
  await createConfirmedAndSignIn(page, name);
  await expect(page).toHaveURL(/\/onboarding/);
  await deleteElsewhere(name);
  await page.goto("/onboarding").catch(() => {});
  await expectWorkingSignIn(page);
});

test("Flow AJ: a live account is never signed out by the check", async ({ page }) => {
  const name = username("deadl");
  await signUp(page, name);
  await page.goto("/login?ended=1"); // the marker alone (e.g. from a link) proves nothing
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  expect((await authCookies(page)).length).toBeGreaterThan(0);
  await page.goto("/progress");
  await expect(page.getByRole("link", { name: "Profile" }).first()).toBeVisible();
  await page.goto("/login");
  await expect(page).toHaveURL(/\/progress/);
});
