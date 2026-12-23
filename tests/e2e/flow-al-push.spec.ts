import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { hostedAdmin, signUp, signedInClient, username } from "./helpers";

/**
 * Flow AL — message notifications on a device. STAGING ONLY, like Flow AD. The push service itself is stubbed (a test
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
  const offer = page.getByRole("region", { name: "Message notifications" });
  await expect(offer).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/push-inbox.png` });
  expect(await devices(id)).toBe(0); // nothing until asked for
  await offer.getByRole("button", { name: "Turn on" }).click();
  await expect(offer).toBeHidden();
  expect(await devices(id)).toBe(1);

  await page.goto("/settings?tab=app");
  const toggle = page.getByRole("switch", { name: "Messages on this device" });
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
  await expect.poll(async () => (await shown())[1]).toEqual({ title: "SBLift", body: "You have a new message", tag: "message", url: "/community/messages" });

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
  } finally {
    await real?.close();
    chrome.kill();
    await new Promise((r) => setTimeout(r, 1000));
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
});
