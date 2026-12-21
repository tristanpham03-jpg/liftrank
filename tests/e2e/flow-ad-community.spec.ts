import { expect, test, type Browser } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { makeModerator, signUp, username } from "./helpers";

/**
 * Flow AD — Community Milestone 1 end to end: post with an audience, follow, Following vs Community feeds,
 * comment, reply, Helpful, report, notifications.
 *
 * STAGING ONLY. Runs only when COMMUNITY_E2E=1 AND the staging guard accepts the target (the allow-listed staging
 * project, never production — see scripts/staging-guard.mjs). Needs milestone1.sql applied to staging and the app
 * built with COMMUNITY_ENABLED=1 (and not COMMUNITY_FIXTURES). Creates throwaway accounts there.
 */
const guard = checkStagingTarget(guardInputs());
test.skip(process.env.COMMUNITY_E2E !== "1" || !guard.ok, `staging only: ${guard.reasons.join("; ") || "set COMMUNITY_E2E=1"}`);

async function person(browser: Browser, base: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const name = username(base);
  await signUp(page, name);
  return { page, name };
}

test("posts, follows, comments and reports respect audiences", async ({ browser }) => {
  const a = await person(browser, "cm_auth");
  const b = await person(browser, "cm_view");

  // A posts once to Community (the default, shown plainly) and once to Followers.
  await a.page.goto("/community/new");
  await expect(a.page.getByTestId("audience-explain")).toHaveText("Anyone signed in to SBLift.");
  await a.page.getByLabel("Post").fill(`Community hello ${a.name}`);
  await a.page.getByRole("button", { name: "Publish to Community" }).click();
  await expect(a.page.getByTestId("post-body")).toHaveText(`Community hello ${a.name}`);
  const communityUrl = a.page.url();

  await a.page.goto("/community/new");
  await a.page.getByLabel("Post").fill(`Followers only ${a.name}`);
  await a.page.getByRole("radio", { name: "Followers" }).click();
  await expect(a.page.getByTestId("audience-explain")).toContainText("Followers aren't approved");
  await a.page.getByRole("button", { name: "Publish to Followers" }).click();
  await expect(a.page.getByTestId("post-body")).toHaveText(`Followers only ${a.name}`);
  const followersUrl = a.page.url();

  // Physique beyond Friends needs the explicit confirmation.
  await a.page.goto("/community/new");
  await a.page.getByLabel("Post").fill("Physique check");
  await a.page.getByRole("button", { name: "Physique" }).click();
  await expect(a.page.getByRole("button", { name: "Publish to Community" })).toBeDisabled();

  // B, not following: sees the Community post, not the Followers one.
  await b.page.goto("/community");
  await expect(b.page.getByText(`Community hello ${a.name}`)).toBeVisible();
  await expect(b.page.getByText(`Followers only ${a.name}`)).toHaveCount(0);
  await b.page.goto(followersUrl);
  await expect(b.page.getByTestId("post-body")).toHaveCount(0);

  // B follows A → the Followers post appears in Following.
  await b.page.goto(`/community/u/${a.name}`);
  await b.page.getByRole("button", { name: "Follow" }).click();
  await expect(b.page.getByRole("button", { name: "Following" })).toBeVisible();
  await b.page.goto("/community?feed=following");
  await expect(b.page.getByText(`Followers only ${a.name}`)).toBeVisible();

  // B comments; A replies and marks it helpful; B reports the post.
  await b.page.goto(communityUrl);
  await b.page.getByLabel("Add a comment").fill("Nice work");
  await b.page.getByRole("button", { name: "Comment" }).click();
  await expect(b.page.getByTestId("comment").filter({ hasText: "Nice work" })).toBeVisible();

  await a.page.goto(communityUrl);
  await a.page.getByRole("button", { name: "Mark helpful" }).click();
  await expect(a.page.getByText("Helpful", { exact: true })).toBeVisible();
  await a.page.getByRole("button", { name: "Reply" }).click();
  await a.page.getByLabel("Reply").fill("Thanks!");
  await a.page.getByRole("button", { name: "Reply" }).last().click();
  await expect(a.page.getByTestId("comment").filter({ hasText: "Thanks!" })).toBeVisible();

  await a.page.goto("/notifications");
  await expect(a.page.getByText(/followed you/)).toBeVisible();
  await expect(a.page.getByText(/commented on your post/)).toBeVisible();

  await b.page.goto(communityUrl);
  await b.page.getByRole("button", { name: "Report post" }).click();
  await b.page.getByRole("radio", { name: "Spam" }).click();
  await b.page.getByRole("button", { name: "Send report" }).click();
  await expect(b.page.getByText("Thanks. A moderator will take a look.")).toBeVisible();

  // A moderator removes the post: gone for B, and out of the feed.
  const m = await person(browser, "cm_mod");
  await makeModerator(m.name);
  await m.page.goto("/moderation");
  const card = m.page.getByTestId("report-review").filter({ hasText: `Community hello ${a.name}` });
  await expect(card).toContainText(`Post by @${a.name}`);
  await card.getByRole("button", { name: "Remove post" }).click();
  await expect(m.page.getByText(`Post by @${a.name}: remove post: done.`)).toBeVisible();
  await b.page.goto(communityUrl);
  await expect(b.page.getByTestId("post-body")).toHaveCount(0);
  await b.page.goto("/community");
  await expect(b.page.getByText(`Community hello ${a.name}`)).toHaveCount(0);
});

test("deleting an account removes its comments but keeps other people's replies", async ({ browser }) => {
  const host = await person(browser, "cm_host");
  const gone = await person(browser, "cm_gone");
  await host.page.goto("/community/new");
  await host.page.getByLabel("Post").fill(`Deletion check ${host.name}`);
  await host.page.getByRole("button", { name: "Publish to Community" }).click();
  await expect(host.page.getByTestId("post-body")).toBeVisible();
  const url = host.page.url();

  await gone.page.goto(url);
  await gone.page.getByLabel("Add a comment").fill("Soon deleted");
  await gone.page.getByRole("button", { name: "Comment" }).click();
  await expect(gone.page.getByTestId("comment").filter({ hasText: "Soon deleted" })).toBeVisible();

  await host.page.goto(url);
  await host.page.getByRole("button", { name: "Reply" }).click();
  await host.page.getByLabel("Reply").fill("Reply that stays");
  await host.page.getByRole("button", { name: "Reply" }).last().click();
  await expect(host.page.getByTestId("comment").filter({ hasText: "Reply that stays" })).toBeVisible();

  await gone.page.goto("/settings?tab=account");
  await gone.page.getByText("Delete account").click();
  await gone.page.getByLabel("Type your username to confirm").fill(gone.name);
  await gone.page.getByRole("button", { name: "Permanently delete my account" }).click();
  await expect(gone.page.getByText("Your account has been deleted.")).toBeVisible();

  await host.page.goto(url);
  await expect(host.page.getByTestId("comment-placeholder")).toBeVisible();
  await expect(host.page.getByText("Reply that stays")).toBeVisible();
  await expect(host.page.getByText("Soon deleted")).toHaveCount(0);
  await expect(host.page.getByText(gone.name)).toHaveCount(0);
});
