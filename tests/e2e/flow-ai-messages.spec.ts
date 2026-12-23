import { expect, test, type Browser, type Page } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { hostedAdmin, signUp, signedInClient, username } from "./helpers";

/** Flow AI — messages: friends write freely, others send one request; block, unsend, report. STAGING ONLY, like Flow AD. */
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
const say = async (page: Page, text: string) => {
  await page.getByPlaceholder("Message", { exact: true }).fill(text);
  await page.getByRole("button", { name: "Send", exact: true }).click();
};
const bubble = (page: Page, text: string) => page.getByTestId("message").filter({ hasText: text });
const id = async (n: string) => (await hostedAdmin()!.from("profiles").select("id").eq("username", n).single()).data!.id as string;

test("a request waits, accepting opens it, and messages arrive on their own", async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, "dm_a"), person(browser, "dm_b")]);

  // From the profile: B asks once, then waits.
  await b.page.goto(`/u/${a.name}`);
  await b.page.getByRole("link", { name: "Message", exact: true }).click();
  await expect(b.page.getByText("this goes as a request")).toBeVisible();
  await say(b.page, "Do you count warm-ups toward weekly sets?");
  await expect(bubble(b.page, "warm-ups")).toBeVisible();
  await expect(b.page.getByText(`once @${a.name} accepts`)).toBeVisible();
  await expect(b.page.getByPlaceholder("Message", { exact: true })).toHaveCount(0);
  await shot(b.page, "dm-waiting");

  // A sees the badge and the request, apart from chats.
  await a.page.goto("/community");
  await a.page.getByRole("link", { name: "Messages, 1 unread" }).click();
  await expect(a.page.getByRole("heading", { name: "Requests" })).toBeVisible();
  await a.page.getByTestId("chat").getByRole("link").click();
  await expect(a.page.getByText(`@${b.name} wants to message you`)).toBeVisible();
  await shot(a.page, "dm-request");
  await a.page.getByRole("button", { name: "Accept" }).click();
  await say(a.page, "No, only sets close to failure.");
  await expect(bubble(a.page, "close to failure")).toBeVisible();
  await expect(a.page.getByRole("link", { name: "Messages", exact: true })).toBeVisible(); // badge gone

  // B's open chat picks it up without a reload, and the composer is back.
  await expect(bubble(b.page, "close to failure")).toBeVisible({ timeout: 15_000 });
  await say(b.page, "Got it. Two in reserve?");
  await expect(bubble(a.page, "Two in reserve")).toBeVisible({ timeout: 15_000 });
  await say(a.page, "One or two on most sets, and the last one closer.");
  await expect(bubble(a.page, "One or two")).toBeVisible();
  await shot(a.page, "dm-chat");
  await a.page.setViewportSize({ width: 320, height: 640 });
  expect(await a.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(a.page, "dm-320");
  await a.page.setViewportSize({ width: 390, height: 844 });

  // A long chat opens at the newest message, with the field in reach.
  const db = await signedInClient(b.name);
  const aId = await id(a.name);
  for (let i = 1; i <= 12; i++) await db.rpc("send_message", { p_to: aId, p_client_id: crypto.randomUUID(), p_body: `Line ${i} of a longer conversation, enough to scroll` });
  await a.page.reload();
  await expect(bubble(a.page, "Line 12 of")).toBeInViewport();
  await expect(a.page.getByPlaceholder("Message", { exact: true })).toBeInViewport();
  await expect(bubble(a.page, "warm-ups")).not.toBeInViewport();
  await shot(a.page, "dm-long");

  // A lost connection: nothing vanishes, and trying again sends it once.
  await a.page.route("**/community/messages/**", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await say(a.page, "Sent from the basement");
  await expect(a.page.getByText("Not sent.")).toBeVisible();
  await a.page.unroute("**/community/messages/**");
  await a.page.getByRole("button", { name: "Try again" }).click();
  await expect(bubble(a.page, "basement")).toHaveCount(1);
  await expect(bubble(b.page, "basement")).toHaveCount(1, { timeout: 15_000 });

  // Unsend: gone for both.
  await bubble(a.page, "basement").getByRole("button").click();
  await a.page.getByRole("menuitem", { name: "Unsend" }).click();
  await a.page.getByRole("button", { name: "Unsend" }).click();
  await expect(a.page.getByText("Message removed")).toBeVisible();
  await expect(b.page.getByText("Message removed")).toBeVisible({ timeout: 15_000 });

  // Deleting the chat only empties A's side.
  await a.page.getByRole("button", { name: "Chat options" }).click();
  await a.page.getByRole("menuitem", { name: "Delete chat" }).click();
  await a.page.getByRole("button", { name: "Delete chat" }).click();
  await expect(a.page.getByText("No messages yet")).toBeVisible();
  await b.page.goto("/community/messages");
  await expect(b.page.getByTestId("chat")).toContainText("Message removed");
  await expect(b.page.getByTestId("chat")).toBeVisible();
  await shot(b.page, "dm-inbox");
});

test("declining, blocking, reporting, and nobody else's eyes", async ({ browser }) => {
  const [a, c, mod] = await Promise.all([person(browser, "dm_d"), person(browser, "dm_c"), person(browser, "dm_mod")]);
  const admin = hostedAdmin()!;
  const [aId, cId, modId] = [await id(a.name), await id(c.name), await id(mod.name)];
  await admin.from("profiles").update({ is_moderator: true }).eq("id", modId);

  // Declined: out of A's list; C is only told it's waiting.
  await c.page.goto(`/community/messages/${a.name}`);
  await say(c.page, "buy my program");
  await expect(c.page.getByText(`once @${a.name} accepts`)).toBeVisible();
  await a.page.goto(`/community/messages/${c.name}`);
  await a.page.getByRole("button", { name: "Decline" }).click();
  await expect(a.page.getByText("No messages yet")).toBeVisible();
  await c.page.reload();
  await expect(c.page.getByText(`once @${a.name} accepts`)).toBeVisible();

  // Friends now: open both ways. A reports C's message.
  await admin.from("friendships").insert({ requester_id: aId, addressee_id: cId, status: "accepted", responded_at: new Date().toISOString() });
  await c.page.reload();
  await say(c.page, "you are weak");
  await say(c.page, "private detail");
  await expect(bubble(c.page, "private detail")).toBeVisible();
  await a.page.goto(`/community/messages/${c.name}`);
  await bubble(a.page, "you are weak").getByRole("button").click();
  await a.page.getByRole("menuitem", { name: "Report" }).click();
  await a.page.getByRole("radio", { name: "Harassment" }).click();
  await a.page.getByRole("button", { name: "Send report" }).click();
  await expect(a.page.getByText("A moderator will take a look")).toBeVisible();

  // The moderator gets that one message, not the chat.
  await mod.page.goto("/moderation");
  const report = mod.page.getByTestId("report-review").filter({ hasText: `Message from @${c.name}` });
  await expect(report).toContainText("you are weak");
  await expect(mod.page.getByText("private detail")).toHaveCount(0);
  expect((await mod.page.request.get(`/community/messages/data?with=${aId}`).then((r) => r.json())).messages).toEqual([]);
  await report.getByRole("button", { name: "Remove message" }).click();
  await expect(mod.page.getByText(/remove message: done/i)).toBeVisible();
  await expect(a.page.getByText("Message removed")).toBeVisible({ timeout: 15_000 });

  // Blocked: C's open chat closes, and the address answers 404.
  await a.page.getByRole("button", { name: "Chat options" }).click();
  await a.page.getByRole("menuitem", { name: "Block" }).click();
  await a.page.getByRole("button", { name: "Block" }).click();
  await expect(a.page.getByText("No messages yet")).toBeVisible();
  await expect(c.page.getByText("You can’t message this person anymore.")).toBeVisible({ timeout: 15_000 });
  await expect(c.page.getByTestId("message")).toHaveCount(0);
  expect((await c.page.request.get(`/community/messages/data?with=${aId}`)).status()).toBe(404);

  // Asking many people at once can't slip past the first-day limit of 3.
  const others = await admin.from("profiles").select("id").not("username", "is", null).not("id", "in", `(${aId},${cId},${modId})`).limit(6);
  const crowd = (others.data ?? []).map((p) => p.id as string);
  if (crowd.length >= 5) {
    const db = await signedInClient(mod.name);
    const sent = await Promise.all(crowd.map((to) => db.rpc("send_message", { p_to: to, p_client_id: crypto.randomUUID(), p_body: "limit test" })));
    expect(sent.filter((r) => !r.error).length).toBeLessThanOrEqual(3);
    expect(sent.some((r) => r.error?.message.includes("too_many_message_requests"))).toBe(true);
  }

  // Signed out: nothing.
  const out = await browser.newContext();
  expect((await out.request.get(`/community/messages/data?with=${aId}`, { maxRedirects: 0 })).status()).not.toBe(200);
  await out.close();
});
