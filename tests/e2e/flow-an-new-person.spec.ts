import { expect, test, type Browser, type Page } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { encodeCursor } from "../../src/lib/community/cursor";
import { createConfirmedAndSignIn, hostedAdmin, signUp, username } from "./helpers";

/** Flow AN — a new person: who to follow, an invite link, the first-post card. STAGING ONLY, like Flow AD. */
const guard = checkStagingTarget(guardInputs());
test.skip(process.env.COMMUNITY_E2E !== "1" || !guard.ok, `staging only: ${guard.reasons.join("; ") || "set COMMUNITY_E2E=1"}`);

const open = async (browser: Browser) => (await browser.newContext()).newPage();
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("Flow AN: follow someone, get an invite link, write a first post", async ({ browser }) => {
  const [poster, page] = await Promise.all([open(browser), open(browser)]);
  const them = username("np_a");
  const me = username("np_b");
  await Promise.all([signUp(poster, them), signUp(page, me)]);

  const admin = hostedAdmin()!;
  const { data } = await admin.from("profiles").select("id").eq("username", them).single();
  const words = `Hello from ${them}`;
  const post = { author_id: data!.id, client_id: crypto.randomUUID(), body: words, audience: "community" };
  expect((await admin.from("posts").insert(post)).error).toBeNull();

  await page.getByRole("link", { name: "Skip for now" }).click();
  await expect(page.getByRole("heading", { name: "Find your people" })).toBeVisible();
  const row = page.getByTestId("person").filter({ hasText: `@${them}` });
  await row.getByRole("button", { name: `Follow @${them}` }).click();
  const following = row.getByRole("button", { name: `Following @${them}` });
  await expect(following).not.toHaveAttribute("aria-busy", "true");
  await page.waitForTimeout(1000); // the refresh that follows must not take the row away
  await expect(following).toBeVisible();
  await page.getByRole("button", { name: "Invite friends" }).click();
  await expect(page.getByTestId("invite-link").locator("p").first()).toHaveText(/\/f\/[0-9a-f]{64}$/);
  await shot(page, "an-find-people");
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await fits(page)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: /Done, take me to Training/ }).click();
  await expect(page).toHaveURL(/\/training/);

  await page.goto("/community?feed=following");
  await expect(page.getByTestId("post-card").filter({ hasText: words })).toBeVisible();
  await expect(page.getByTestId("first-post")).toHaveCount(0);
  await page.goto("/community");
  await shot(page, "an-first-post");
  await page.getByTestId("first-post").getByRole("link", { name: "Write your first post" }).click();
  await expect(page.getByPlaceholder(/How long have you been lifting/)).toBeVisible();
  await shot(page, "an-composer");
  await page.getByLabel("Post", { exact: true }).fill(`Two years in, from ${me}`);
  await page.getByRole("button", { name: "Publish to Community" }).click();
  await expect(page).toHaveURL(/\/community\/p\//);
  await page.goto("/community");
  await expect(page.getByTestId("post-card").filter({ hasText: `Two years in, from ${me}` })).toBeVisible();
  await expect(page.getByTestId("first-post")).toHaveCount(0);

  // Closed once, it stays closed. (The poster's own post was removed first, so they count as new again.)
  await admin.from("posts").delete().eq("author_id", data!.id);
  await poster.goto("/community");
  await poster.getByTestId("first-post").getByRole("button", { name: "Hide" }).click();
  await expect(poster.getByTestId("first-post")).toHaveCount(0);
  await expect.poll(async () => (await poster.context().cookies()).some((c) => c.name === "sblift_first_post_hidden")).toBe(true);
  await poster.reload();
  await expect(poster.getByTestId("post-card").first()).toBeVisible();
  await expect(poster.getByTestId("first-post")).toHaveCount(0);

  // Past the oldest post isn't an empty community.
  await poster.goto(`/community?before=${encodeURIComponent(encodeCursor({ at: "2000-01-01T00:00:00.000Z", id: "00000000-0000-4000-8000-000000000000" }))}`);
  await expect(poster.getByText("No older posts")).toBeVisible();
  await expect(poster.getByText("Be the first to post")).toHaveCount(0);
});

test("Flow AN: an invited person can say not now and still sets up", async ({ browser }) => {
  const [a, b] = await Promise.all([open(browser), open(browser)]);
  await signUp(a, username("np_c"));
  await a.goto("/friends");
  await a.getByRole("button", { name: "Invite friends" }).click();
  const link = (await a.getByTestId("invite-link").locator("p").first().textContent())!.trim();
  await b.goto(new URL(link).pathname);
  await b.getByRole("link", { name: "Create an account" }).click();
  await expect(b).toHaveURL(/\/signup/);
  const name = username("np_d");
  await createConfirmedAndSignIn(b, name);
  await b.getByRole("link", { name: "Pick a username first" }).click();
  await b.getByLabel("Username").fill(name);
  await b.getByRole("button", { name: "Continue" }).click();
  await expect(b.getByRole("button", { name: /^Add .* as a friend$/ })).toBeVisible();
  await shot(b, "an-invited");
  await b.getByRole("link", { name: "Not now" }).click();
  await expect(b).toHaveURL(/\/onboarding\/gym$/);
});
