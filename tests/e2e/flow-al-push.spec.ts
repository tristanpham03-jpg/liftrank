import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { hostedAdmin, signUp, signedInClient, username } from "./helpers";

/**
 * Flow AL — phone notifications (messages, friend requests, comments, follows). STAGING ONLY, like Flow AD. The push service itself is stubbed (a test
 * browser can't register with one); the real script (public/sw.js) is run with messages delivered by the browser's debugger.
 */
const guard = checkStagingTarget(guardInputs());
test.skip(process.env.COMMUNITY_E2E !== "1" || !guard.ok, `staging only: ${guard.reasons.join("; ") || "set COMMUNITY_E2E=1"}`);

// The default stripped-down headless browser always blocks notifications; the full one doesn't.
test.use({ channel: "chromium" });

/** Real permission and service worker; a made-up subscription that, like a real one, outlives the page. */
async function stubPush(page: Page) {
  await page.context().grantPermissions(["notifications"]);
  await page.addInitScript(() => {
    const make = (endpoint: string) => ({
      endpoint,
      toJSON: () => ({ endpoint, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } }),
      unsubscribe: async () => (localStorage.removeItem("test-sub"), true),
    });
    PushManager.prototype.getSubscription = async () => (localStorage.getItem("test-sub") ? make(localStorage.getItem("test-sub")!) : null) as unknown as PushSubscription;
    PushManager.prototype.subscribe = async (o) => {
      if ((o!.applicationServerKey as Uint8Array).length !== 65 || !o!.userVisibleOnly) throw new Error("bad options");
      localStorage.setItem("test-sub", `https://fcm.googleapis.com/fcm/send/test-${crypto.randomUUID()}`);
      return make(localStorage.getItem("test-sub")!) as unknown as PushSubscription;
    };
  });
}
async function devices(id: string) {
  const { data, error } = await hostedAdmin()!.from("push_subscriptions").select("endpoint").eq("user_id", id);
  expect(error).toBeNull();
  return data!.length;
}

test("Flow AL: turn on, off, sign out, and come back", async ({ page }) => {
  await stubPush(page);
  const name = username("psh_a");
  await signUp(page, name);
  const id = (await (await signedInClient(name)).auth.getUser()).data.user!.id;

  await page.goto("/community/messages");
  const offer = page.getByRole("region", { name: "Phone notifications" });
  await expect(offer).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/push-inbox.png` });
  expect(await devices(id)).toBe(0); // nothing until asked for
  await offer.getByRole("button", { name: "Turn on" }).click();
  await expect(offer).toBeHidden();
  expect(await devices(id)).toBe(1);

  await page.goto("/settings?tab=app");
  const toggle = page.getByRole("switch", { name: "Notifications on this device" });
  await expect(toggle).toBeChecked();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/push-settings.png` });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect.poll(() => devices(id)).toBe(0);
  await toggle.click();
  await expect(toggle).toBeChecked();
  expect(await devices(id)).toBe(1);

  // Signing out forgets the device at once.
  await page.goto("/settings?tab=account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(/\/(login)?$/);
  expect(await devices(id)).toBe(0);

  // Someone else on this device: off until they choose, and nothing is saved for them.
  const other = username("psh_b");
  await signUp(page, other);
  const otherId = (await (await signedInClient(other)).auth.getUser()).data.user!.id;
  await page.goto("/settings?tab=app");
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeEnabled();
  expect(await devices(otherId)).toBe(0);
  expect(await devices(id)).toBe(0);
});

test("Flow AL: the notification shows and opens the chat; iPhones are told how", async ({ page, browser, baseURL }) => {
  await page.context().grantPermissions(["notifications"]);
  const [a, b] = [username("psh_c"), username("psh_d")];
  const other = await (await browser.newContext()).newPage();
  await Promise.all([signUp(page, a), signUp(other, b)]);
  await page.goto("/community/messages");
  await page.evaluate(() => navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).then(() => undefined));

  const cdp = await page.context().newCDPSession(page);
  const registration = new Promise<string>((resolve) => {
    cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { if (e.registrations[0]) resolve(e.registrations[0].registrationId); });
  });
  await cdp.send("ServiceWorker.enable");
  const registrationId = await registration;
  const deliver = (data: string) => cdp.send("ServiceWorker.deliverPushMessage", { origin: new URL(baseURL!).origin, registrationId, data });
  // Recorded as the script shows them: read back later, macOS may already have cleared them.
  type Shown = { title: string; body: string; tag: string; url: string };
  const worker = page.context().serviceWorkers()[0];
  await worker.evaluate(() => {
    const sw = self as unknown as { registration: ServiceWorkerRegistration; shown: object[] };
    const show = sw.registration.showNotification.bind(sw.registration);
    sw.shown = [];
    sw.registration.showNotification = async (title, o) => {
      await show(title, o);
      sw.shown.push({ title, body: o!.body, tag: o!.tag, url: o!.data.url });
    };
  });
  const shown = () => worker.evaluate(() => (self as unknown as { shown: Shown[] }).shown);
  const url = `/community/messages/${b}`;
  await deliver(JSON.stringify({ title: "Sam", body: "hi", tag: "chat-1", url }));
  await expect.poll(shown).toEqual([{ title: "Sam", body: "hi", tag: "chat-1", url }]);
  await deliver("not json"); // still shows something
  await expect.poll(async () => (await shown())[1]).toEqual({ title: "SBLift", body: "You have something new", tag: "sblift", url: "/notifications" });

  // A tap, minus the operating system: bringing a window forward needs a real one.
  await worker.evaluate((to) => {
    (self as unknown as { WindowClient: { prototype: { focus: () => Promise<unknown> } } }).WindowClient.prototype.focus = async () => undefined;
    self.dispatchEvent(Object.assign(new Event("notificationclick"), { notification: { close() {}, data: { url: to } }, waitUntil() {} }));
  }, url);
  await expect(page).toHaveURL(new RegExp(`${url}$`));

  const iphone = await (await browser.newContext({ storageState: await page.context().storageState(), userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" })).newPage();
  await iphone.goto("/community/messages");
  await expect(iphone.getByText(/Add to Home Screen/)).toBeVisible();
  await expect(iphone.getByRole("button", { name: "Turn on" })).toHaveCount(0);
  if (process.env.SHOTS) await iphone.screenshot({ path: `${process.env.SHOTS}/push-iphone.png` });
  await iphone.getByRole("button", { name: "Close" }).click();
  await iphone.reload();
  await expect(iphone.getByText("No messages yet")).toBeVisible();
  await expect(iphone.getByText(/Add to Home Screen/)).toBeHidden();
});

test("Flow AL: friend requests, answers, invites, follows, comments and replies each notify the right person", async ({ page: a, browser }) => {
  test.setTimeout(120_000);
  const [an, bn, cn] = [username("psh_g"), username("psh_h"), username("psh_i")];
  const [b, c] = await Promise.all([0, 1].map(async () => (await browser.newContext()).newPage()));
  await Promise.all([signUp(a, an), signUp(b, bn), signUp(c, cn)]);
  const clients = await Promise.all([an, bn, cn].map(signedInClient));
  const [ai, bi, ci] = await Promise.all(clients.map(async (x) => (await x.auth.getUser()).data.user!.id));
  const admin = hostedAdmin()!;
  const log = async () => {
    const { data, error } = await admin.from("push_log").select("actor_id, recipient_id, type, sent").in("actor_id", [ai, bi, ci]);
    expect(error).toBeNull();
    const who = { [ai]: "a", [bi]: "b", [ci]: "c" };
    return data!.map((r) => `${r.type} ${who[r.actor_id]}>${who[r.recipient_id]}${r.sent ? "" : " held"}`).sort();
  };
  const post = await admin.from("posts").insert({ author_id: ai, client_id: crypto.randomUUID(), body: "How is my squat?", audience: "community" }).select("id").single();
  expect(post.error).toBeNull();
  const invite = await clients[0].rpc("create_friend_invite");
  expect(invite.error).toBeNull();

  await b.goto(`/u/${an}`);
  await b.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(b.getByRole("button", { name: "Following" })).toBeVisible();
  await expect.poll(log, { timeout: 20_000 }).toEqual(["new_follower b>a"]);

  await b.goto("/friends");
  await b.getByLabel("Search people by username").fill(an);
  await b.getByRole("button", { name: "Add friend" }).click();
  await expect(b.getByText("Requested")).toBeVisible();
  await expect(b.locator('[aria-busy="true"]')).toHaveCount(0); // the request has reached the server
  await c.goto(`/f/${invite.data}`);
  await c.getByRole("button", { name: /friend/i }).click();
  await expect(c).toHaveURL(new RegExp(`/u/${an}$`));
  await b.goto(`/community/p/${post.data!.id}`);
  await b.getByLabel("Add a comment").fill("Looks deep to me");
  await b.getByRole("button", { name: "Comment" }).click();
  await expect(b.getByTestId("comment")).toBeVisible();

  await a.goto("/notifications");
  await expect(a.getByRole("region", { name: "Phone notifications" })).toBeVisible();
  if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}/push-bell.png` });
  // Under way before the answers, so the request isn't already settled when its turn comes.
  await expect.poll(log, { timeout: 20_000 }).toEqual(["friend_accepted c>a", "friend_request b>a", "new_follower b>a", "post_comment b>a"]);
  await a.getByRole("button", { name: "Accept" }).click();
  await a.goto(`/community/p/${post.data!.id}`);
  await a.getByRole("button", { name: "Reply" }).click();
  await a.getByLabel("Reply").fill("Thanks!");
  await a.getByRole("button", { name: "Reply" }).last().click();
  await expect.poll(log, { timeout: 20_000 }).toEqual(["comment_reply a>b", "friend_accepted a>b", "friend_accepted c>a", "friend_request b>a", "new_follower b>a", "post_comment b>a"]);

  // Follows and comments can be switched off, and stay off.
  await a.goto("/settings?tab=app");
  for (const name of ["New followers", "Comments and replies"]) await a.getByRole("switch", { name }).click();
  if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}/push-kinds.png`, fullPage: true });
  await a.getByRole("button", { name: "Save settings" }).click();
  await expect(a.getByText("Settings saved.")).toBeVisible();
  await a.reload();
  for (const name of ["New followers", "Comments and replies"]) await expect(a.getByRole("switch", { name })).not.toBeChecked();
  await expect(a.getByRole("switch", { name: "Friend requests" })).toBeChecked();
});

/**
 * The real thing: this computer's Chrome (its own empty profile) registers with Google's service, and a message written
 * in the app arrives there. Opens a window, so only when asked: REAL_PUSH=1. A second, dead address must be forgotten.
 */
test("Flow AL: a message really arrives (REAL_PUSH=1)", async ({ page, baseURL }) => {
  test.skip(process.env.REAL_PUSH !== "1", "set REAL_PUSH=1");
  test.setTimeout(150_000);
  const [a, b] = [username("psh_e"), username("psh_f")];
  await signUp(page, a);
  const cookies = await page.context().cookies();
  await page.context().clearCookies();
  await signUp(page, b);
  const [ida, idb] = await Promise.all([a, b].map(async (n) => (await (await signedInClient(n)).auth.getUser()).data.user!.id));
  const admin = hostedAdmin()!;
  expect((await admin.from("friendships").insert({ requester_id: ida, addressee_id: idb, status: "accepted", responded_at: new Date().toISOString() })).error).toBeNull();

  const profile = mkdtempSync(`${tmpdir()}/sblift-chrome-`);
  const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--remote-debugging-port=9378", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--window-size=500,700", "about:blank"], { stdio: "ignore" });
  let real: Browser | undefined;
  try {
    await expect(async () => { real = await chromium.connectOverCDP("http://127.0.0.1:9378"); }).toPass({ timeout: 15_000 });
    const context = real!.contexts()[0];
    await context.grantPermissions(["notifications"], { origin: new URL(baseURL!).origin });
    await context.addCookies(cookies);
    const phone = await context.newPage();
    await phone.goto(`${baseURL}/community/messages`);
    // A brand-new Chrome can take a while to register; then it says to try again, so do.
    const button = phone.getByRole("button", { name: "Turn on" });
    await expect(button).toBeVisible();
    await expect(async () => {
      if (await button.isVisible()) await button.click({ timeout: 1000 });
      await expect(phone.getByRole("button", { name: /Turn/ })).toHaveCount(0, { timeout: 32_000 });
    }).toPass({ timeout: 70_000 });
    await phone.goto(`${baseURL}/progress`); // not reading messages
    const dead = await admin.from("push_subscriptions").insert({ user_id: ida, endpoint: `https://fcm.googleapis.com/fcm/send/dead-${crypto.randomUUID()}`, p256dh: (await admin.from("push_subscriptions").select("p256dh").eq("user_id", ida).single()).data!.p256dh, auth: "a".repeat(22) });
    expect(dead.error).toBeNull();

    await page.goto(`/community/messages/${a}`);
    await page.getByRole("textbox", { name: "Message" }).fill("Leg day tomorrow?");
    await page.getByRole("button", { name: "Send" }).click();
    const shown = () => phone.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => `${n.title}: ${n.body} -> ${n.data.url}`));
    await expect.poll(shown, { timeout: 30_000 }).toEqual([`${b}: Leg day tomorrow? -> /community/messages/${b}`]);
    await expect.poll(() => devices(ida), { timeout: 15_000 }).toBe(1);

    const post = await admin.from("posts").insert({ author_id: ida, client_id: crypto.randomUUID(), body: "How is my squat?", audience: "community" }).select("id").single();
    expect(post.error).toBeNull();
    await page.goto(`/community/p/${post.data!.id}`);
    await page.getByLabel("Add a comment").fill("Looks deep to me");
    await page.getByRole("button", { name: "Comment" }).click();
    await expect.poll(shown, { timeout: 30_000 }).toContain(`${b}: Commented on your post -> /community/p/${post.data!.id}`);
  } finally {
    await real?.close();
    chrome.kill();
    await new Promise((r) => setTimeout(r, 1000));
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
});
