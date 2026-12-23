import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { hostedAdmin, makeModerator, signUp, username } from "./helpers";

/** Flow AM — liking posts, and verified badges. STAGING ONLY, like Flow AD. */
const guard = checkStagingTarget(guardInputs());
test.skip(process.env.COMMUNITY_E2E !== "1" || !guard.ok, `staging only: ${guard.reasons.join("; ") || "set COMMUNITY_E2E=1"}`);

async function person(browser: Browser, base: string) {
  const page = await (await browser.newContext()).newPage();
  const name = username(base);
  await signUp(page, name);
  const { data } = await hostedAdmin()!.from("profiles").select("id").eq("username", name).single();
  return { page, name, id: data!.id as string };
}
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const newPost = async (author: string, body: string) => {
  const { data, error } = await hostedAdmin()!.from("posts").insert({ author_id: author, client_id: crypto.randomUUID(), body, audience: "community" }).select("id").single();
  expect(error).toBeNull();
  return data!.id as string;
};
const likes = async (post: string) => (await hostedAdmin()!.from("post_likes").select("user_id").eq("post_id", post)).data!.length;

test("Flow AM: like from the feed, one bell row for everyone, and taking it back", async ({ browser }) => {
  const [a, b, c] = await Promise.all([person(browser, "lk_a"), person(browser, "lk_b"), person(browser, "lk_c")]);
  const body = `Squats moved well ${a.name}`;
  const post = await newPost(a.id, body);

  await b.page.goto("/community");
  const card = b.page.getByTestId("post-card").filter({ hasText: body });
  const heart = card.getByRole("button", { name: /^Like,/ });
  await expect(heart).toHaveAccessibleName("Like, 0 likes");
  const box = (await heart.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(heart).toHaveAccessibleName("Like, 1 like");
  await expect(b.page).toHaveURL(/\/community$/); // the card's own link didn't open
  await expect.poll(() => likes(post)).toBe(1);
  await shot(b.page, "like-feed");

  // The post agrees; undone there, Back doesn't bring the old heart back.
  await card.getByRole("link", { name: "Open post" }).click();
  await expect(b.page).toHaveURL(new RegExp(`/community/p/${post}`));
  await expect(heartOn(b.page)).toHaveAttribute("aria-pressed", "true");
  await shot(b.page, "like-post");
  await heartOn(b.page).click();
  await expect.poll(() => likes(post)).toBe(0);
  await b.page.goBack();
  await expect(heart).toHaveAccessibleName("Like, 0 likes");
  // Quick taps: the last one wins.
  for (let i = 0; i < 3; i++) await heart.click();
  await expect(heart).toHaveAccessibleName("Like, 1 like");
  await expect.poll(() => likes(post)).toBe(1);
  await b.page.waitForTimeout(1500);
  expect(await likes(post)).toBe(1);
  await b.page.reload();
  await expect(heart).toHaveAttribute("aria-pressed", "true");

  await c.page.goto(`/community/p/${post}`);
  await heartOn(c.page).click();
  await expect(heartOn(c.page)).toHaveAccessibleName("Like, 2 likes");
  await expect.poll(() => likes(post)).toBe(2);
  await a.page.goto("/notifications");
  await expect(a.page.getByText(`${c.name} and 1 other liked your post.`)).toBeVisible();
  await expect(a.page.getByText(/liked your post/)).toHaveCount(1);
  await shot(a.page, "like-bell");

  // Refused: it goes back to how it was, and says so.
  await hostedAdmin()!.from("posts").update({ removed_at: new Date().toISOString(), body: null }).eq("id", post);
  await hostedAdmin()!.from("post_likes").delete().eq("post_id", post);
  await heart.click(); // taking it back is always allowed
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await heart.click();
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  expect(await fits(b.page)).toBe(true);
});

const heartOn = (page: Page) => page.getByRole("button", { name: /^Like,/ });

test("Flow AM: a moderator gives a badge; it shows everywhere and goes with a new name", async ({ browser }) => {
  test.setTimeout(120_000);
  const [m, v, x] = await Promise.all([person(browser, "vb_mod"), person(browser, "vb_ver"), person(browser, "vb_see")]);
  await makeModerator(m.name);
  const admin = hostedAdmin()!;
  await admin.from("profiles").update({ display_name: "Anneliese Quillfeather-Montgomery" }).eq("id", v.id);
  const post = await newPost(v.id, `Volume notes ${v.name}`);
  await admin.from("comments").insert({ post_id: post, author_id: v.id, body: "More soon" });
  await admin.from("friendships").insert({ requester_id: v.id, addressee_id: x.id, status: "accepted", responded_at: new Date().toISOString() });
  const badge = (page: Page | Locator) => page.getByRole("img", { name: "Verified account" });

  await x.page.goto(`/u/${v.name}`);
  await expect(x.page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(badge(x.page)).toHaveCount(0);
  await expect(x.page.getByRole("button", { name: /verified badge/ })).toHaveCount(0); // moderators only

  await m.page.goto(`/u/${v.name}`);
  await m.page.getByRole("button", { name: "Give verified badge" }).click();
  await m.page.getByRole("button", { name: "Give badge" }).click();
  await expect(m.page.getByRole("button", { name: "Remove verified badge" })).toBeVisible();
  await expect(badge(m.page)).toBeVisible();

  await x.page.setViewportSize({ width: 320, height: 640 });
  await x.page.goto(`/u/${v.name}`);
  await expect(badge(x.page)).toBeInViewport({ ratio: 1 }); // a long name doesn't push it out
  expect(await fits(x.page)).toBe(true);
  await shot(x.page, "badge-profile");
  await x.page.goto("/community");
  await expect(badge(x.page.getByTestId("post-card").filter({ hasText: v.name }))).toBeVisible();
  expect(await fits(x.page)).toBe(true);
  await shot(x.page, "badge-feed");
  await x.page.goto(`/community/p/${post}`);
  await expect(badge(x.page)).toHaveCount(2); // author and comment
  await shot(x.page, "badge-post");
  await x.page.goto("/community/people");
  await x.page.getByLabel("Search people").fill("quillf");
  await expect(badge(x.page.getByTestId("person").filter({ hasText: `@${v.name}` }))).toBeVisible();
  await x.page.goto(`/community/messages/${v.name}`);
  await expect(badge(x.page)).toBeVisible();

  // Their own Settings: other changes keep it, a new name doesn't.
  const has = async () => (await admin.from("profiles").select("verified_at").eq("id", v.id).single()).data!.verified_at !== null;
  await v.page.goto("/settings");
  await expect(v.page.getByText("Changing your name or username removes your verified badge.")).toBeVisible();
  await v.page.getByLabel("Bio").fill("Coach");
  await v.page.getByRole("button", { name: "Save settings" }).click();
  await expect(v.page.getByText("Settings saved.")).toBeVisible();
  expect(await has()).toBe(true);
  await v.page.getByLabel("Name", { exact: true }).fill("Someone Famous");
  await v.page.getByRole("button", { name: "Save settings" }).click();
  await expect.poll(has).toBe(false);
  await x.page.goto(`/u/${v.name}`);
  await expect(x.page.getByRole("heading", { level: 1, name: "Someone Famous" })).toBeVisible();
  await expect(badge(x.page)).toHaveCount(0);
});
