import { expect, test, type Browser, type Page } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { hostedAdmin, signUp, username } from "./helpers";

/** Flow AF — finding people: search, suggestions and the way out of them, followers and following. STAGING ONLY, like Flow AD. */
const guard = checkStagingTarget(guardInputs());
test.skip(process.env.COMMUNITY_E2E !== "1" || !guard.ok, `staging only: ${guard.reasons.join("; ") || "set COMMUNITY_E2E=1"}`);

async function person(browser: Browser, base: string) {
  const page = await (await browser.newContext()).newPage();
  const name = username(base);
  await signUp(page, name);
  return { page, name };
}
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("search, follow, followers, and switching suggestions off", async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, "fp_a"), person(browser, "fp_b")]);
  const admin = hostedAdmin()!;
  await admin.from("profiles").update({ display_name: "Anneliese Quillfeather-Montgomery", bio: "Training for size. Notes on volume, exercise choice and eating enough." }).eq("username", a.name);

  // B finds A by the second word of their name, and follows from the results.
  await b.page.goto("/community");
  await b.page.getByRole("link", { name: "People", exact: true }).click();
  await expect(b.page).toHaveURL(/\/community\/people$/);
  await shot(b.page, "people");
  await b.page.getByLabel("Search people").fill("quillf");
  const row = b.page.getByTestId("person").filter({ hasText: `@${a.name}` });
  await row.getByRole("button", { name: `Follow @${a.name}` }).click();
  await expect(row.getByRole("button", { name: `Following @${a.name}` })).toHaveAttribute("aria-pressed", "true");
  await expect(row.getByRole("button")).not.toHaveAttribute("aria-busy", "true");
  await shot(b.page, "people-search");
  await b.page.setViewportSize({ width: 320, height: 640 });
  expect(await fits(b.page)).toBe(true);
  await shot(b.page, "people-search-320");
  await b.page.getByLabel("Search people").fill("nobody-has-this");
  await expect(b.page.getByText("No one found for “nobody-has-this”.")).toBeVisible();
  await b.page.goto("/community");
  await expect(b.page.getByRole("link", { name: "Boards", exact: true })).toBeVisible();
  expect(await fits(b.page)).toBe(true);
  await shot(b.page, "community-320");
  await b.page.goto("/community/followers?list=following");
  await expect(b.page.getByTestId("person").filter({ hasText: `@${a.name}` })).toBeVisible();

  // A sees B under Followers (from the count on their profile), follows back, then removes them.
  await a.page.goto(`/u/${a.name}`);
  await a.page.getByRole("link", { name: "1 Follower" }).click();
  const fan = a.page.getByTestId("person").filter({ hasText: `@${b.name}` });
  await fan.getByRole("button", { name: `Follow @${b.name}` }).click();
  await expect(fan.getByRole("button", { name: `Following @${b.name}` })).toBeVisible();
  await shot(a.page, "followers");
  await fan.getByRole("button", { name: "Remove follower" }).click();
  await a.page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(fan).toHaveCount(0);
  await a.page.reload();
  await expect(a.page.getByText("No followers yet")).toBeVisible();

  // Someone else's profile shows the count, never the list.
  await b.page.goto(`/u/${a.name}`);
  await expect(b.page.getByText("Followers", { exact: true })).toBeVisible();
  await expect(b.page.getByRole("link", { name: /Followers?$/ })).toHaveCount(0);

  // The switch in Settings saves. (Who is suggested is tested in people.test.sql.)
  await a.page.goto("/settings");
  await a.page.getByLabel("Suggest me to other people").click();
  await a.page.getByRole("button", { name: "Save settings" }).click();
  await expect(a.page.getByText("Settings saved.")).toBeVisible();
  await a.page.reload();
  await expect(a.page.getByLabel("Suggest me to other people")).not.toBeChecked();
});
