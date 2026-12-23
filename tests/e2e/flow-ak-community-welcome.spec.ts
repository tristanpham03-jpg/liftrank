import { expect, test } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { signUp, username } from "./helpers";

/** Flow AK — the community message shows once, the first time the Community page is opened, and nowhere else. STAGING ONLY, like Flow AD. */
const guard = checkStagingTarget(guardInputs());
test.skip(process.env.COMMUNITY_E2E !== "1" || !guard.ok, `staging only: ${guard.reasons.join("; ") || "set COMMUNITY_E2E=1"}`);
test.use({ storageState: { cookies: [], origins: [] } }); // the other flows start with it already seen

test("Flow AK: shown once, only on the Community page", async ({ page }) => {
  const message = page.getByRole("alertdialog", { name: /lift each other up/ });
  const community = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Community" });
  await signUp(page, username("wlc_a"));
  for (const path of ["/progress", "/training"]) {
    await page.goto(path);
    await expect(community).toBeVisible();
    await page.waitForTimeout(800);
    await expect(message).toBeHidden();
  }

  await community.click(); // the usual way in: the tab
  await expect(message).toBeVisible();
  if (process.env.SHOTS) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.SHOTS}/welcome.png` });
  }
  await message.getByRole("button", { name: "I’m in" }).click();
  await expect(message).toBeHidden();
  await expect(page).toHaveURL(/\/community$/);

  await page.goto("/progress");
  await community.click();
  await expect(page).toHaveURL(/\/community$/);
  await page.waitForTimeout(800);
  await expect(message).toBeHidden();
  await page.reload();
  await page.waitForTimeout(800);
  await expect(message).toBeHidden();
});
