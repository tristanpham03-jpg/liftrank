import { expect, test } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { hostedAdmin, signUp, signedInClient, username } from "./helpers";

/** Flow AK — the community message shows once, the first time the signed-in app opens. STAGING ONLY, like Flow AD. */
const guard = checkStagingTarget(guardInputs());
test.skip(process.env.COMMUNITY_E2E !== "1" || !guard.ok, `staging only: ${guard.reasons.join("; ") || "set COMMUNITY_E2E=1"}`);
test.use({ storageState: { cookies: [], origins: [] } }); // the other flows start with it already seen

test("Flow AK: shown once, not signed out, not during a workout", async ({ page }) => {
  const message = page.getByRole("alertdialog", { name: /lift each other up/ });
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(message).toBeHidden();

  const name = username("wlc_a");
  await signUp(page, name); // ends in onboarding
  await expect(message).toBeHidden();

  // A workout in progress: never in the way.
  const db = await signedInClient(name);
  const uid = (await db.auth.getUser()).data.user!.id;
  const admin = hostedAdmin()!;
  const started = await admin.from("training_sessions").insert({ user_id: uid, day_name: "Push", local_date: new Date().toISOString().slice(0, 10) }).select("id").single();
  expect(started.error).toBeNull();
  await page.goto("/progress");
  await expect(page.getByRole("link", { name: "Community" }).first()).toBeVisible();
  await page.waitForTimeout(800);
  await expect(message).toBeHidden();
  expect((await admin.from("training_sessions").delete().eq("id", started.data!.id)).error).toBeNull();

  await page.goto("/progress");
  await expect(message).toBeVisible();
  if (process.env.SHOTS) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.SHOTS}/welcome.png` });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.screenshot({ path: `${process.env.SHOTS}/welcome-small.png` });
  }
  await message.getByRole("button", { name: "I’m in" }).click();
  await expect(message).toBeHidden();
  for (const path of ["/progress", "/community"]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: "Community" }).first()).toBeVisible();
    await page.waitForTimeout(800);
    await expect(message).toBeHidden();
  }
});
