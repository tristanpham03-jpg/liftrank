import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { devices, expect, test, type Page } from "@playwright/test";
import { makeMp4 } from "../fixtures/video";
import { hostedAdmin, signUp, username, useTestRoutine } from "./helpers";

/**
 * Flow Y: the video library. Recordings from two workouts show in two groups (newest first); Select picks a
 * whole workout or single videos; Save downloads on a computer and opens the share sheet on a phone (stubbed
 * here); Delete removes the chosen ones. Needs E2E_RECORDINGS=1 (the R2 stand-in; never a real bucket).
 */
const db = () => hostedAdmin()!;
const MB = 1024 * 1024;
async function ready() {
  return !!hostedAdmin() && process.env.E2E_RECORDINGS === "1" && !(await db().from("personal_recordings").select("id").limit(1)).error;
}
const dir = mkdtempSync(path.join(tmpdir(), "sblift-lib-"));
const clip = (f: string) => {
  const p = path.join(dir, f);
  writeFileSync(p, makeMp4({ seconds: 5, bytes: MB / 2 }));
  return p;
};

async function workout(page: Page, weight: string) {
  await page.goto("/training");
  await page.getByRole("navigation", { name: "Training days" }).getByRole("link", { name: /^Upper/ }).click();
  await page.getByRole("button", { name: "Start Upper" }).first().click();
  const bench = page.locator("main section").filter({ has: page.getByRole("link", { name: "Barbell Bench Press", exact: true }) });
  await bench.getByLabel("Set 1 weight (lb)").fill(weight);
  await bench.getByLabel("Set 1 reps").fill("5");
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "End and save session" }).click();
  await expect(page).toHaveURL(/saved=/);
}

async function upload(page: Page, sessionId: string, name: string) {
  await page.goto(`/training/sessions/${sessionId}`);
  await page.getByRole("button", { name: "Add recording for Barbell Bench Press" }).click();
  const dialog = page.getByRole("dialog", { name: "Add recording" });
  await dialog.getByRole("radio", { name: /Set 1/ }).check();
  await dialog.getByTestId("upload-input").setInputFiles(clip(name));
  await expect(page.getByTestId("upload-tray")).toContainText("saved", { timeout: 30_000 });
}

test("Flow Y: video library groups by workout; select to save and delete", async ({ browser }) => {
  test.skip(!(await ready()), "Needs E2E_RECORDINGS=1 (R2 stand-in) and the hosted database.");
  test.setTimeout(300_000);
  const name = username("vlib");
  const ctx = await browser.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  await signUp(page, name);
  const uid = (await db().from("profiles").select("id").eq("username", name).single()).data!.id as string;

  // Empty library first, reached from the profile (not the tab bar).
  await page.goto("/profile");
  await page.getByRole("link", { name: "Video library" }).click();
  await expect(page).toHaveURL(/\/recordings$/);
  await expect(page.getByTestId("library-empty")).toBeVisible();

  await useTestRoutine(page, "ul");
  await workout(page, "185");
  await workout(page, "205");
  const sessions = (await db().from("training_sessions").select("id").eq("user_id", uid).eq("status", "completed").order("ended_at")).data!;
  const [first, second] = sessions.map((s) => s.id as string);
  await upload(page, first, "older.mp4");
  await upload(page, second, "a.mp4");
  await upload(page, second, "b.mp4");

  // The workout page links to its videos.
  await page.goto(`/training/sessions/${second}`);
  await expect(page.getByTestId("session-videos")).toContainText("2 videos from this workout");
  await page.getByTestId("session-videos").click();
  await expect(page).toHaveURL(new RegExp(`/recordings#session-${second}$`));

  const groups = page.getByTestId("library-group");
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0)).toContainText("2 videos");
  await expect(groups.nth(1)).toContainText("1 video");
  await expect(groups.nth(0).getByRole("heading")).toHaveText("Upper");

  // Tap to watch.
  await groups.nth(1).getByTestId("library-item").click();
  await expect(page.getByTestId("library-player").locator("video")).toHaveAttribute("src", /response-content-disposition=inline/);
  await page.getByRole("button", { name: "Close" }).click();

  // Select the newer workout and save: on a computer, each one downloads.
  await page.getByTestId("library-select").click();
  await groups.nth(0).getByRole("button", { name: "Select all" }).click();
  await expect(page.getByTestId("library-actions")).toContainText("Save 2");
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  await page.getByTestId("library-save").click();
  await expect.poll(() => downloads.length, { timeout: 15_000 }).toBe(2);
  expect(downloads.every((f) => /^Barbell-Bench-Press-\d{4}-\d{2}-\d{2}-[0-9a-f]{4}\.mp4$/.test(f))).toBe(true);

  // Delete one of them plus the older workout's video.
  await groups.nth(0).getByTestId("library-item").first().click(); // deselect one
  await groups.nth(1).getByTestId("library-item").click();
  await expect(page.getByTestId("library-delete")).toHaveText(/Delete 2/);
  await page.getByTestId("library-delete").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete 2 videos" }).click();
  await expect(page.getByTestId("library-item")).toHaveCount(1);
  await expect(groups).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: "2 videos deleted." })).toBeVisible(); // the server confirmed
  expect((await db().from("personal_recordings").select("id").eq("user_id", uid)).data).toHaveLength(1);
  await page.reload();
  await expect(page.getByTestId("library-item")).toHaveCount(1);

  // On a phone: the video is fetched, then a tap opens the share sheet with the file.
  const phone = await browser.newContext({ ...devices["iPhone 13"], storageState: await ctx.storageState() });
  await phone.addInitScript(() => {
    const w = window as unknown as { __shared: { name: string; size: number }[] };
    w.__shared = [];
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "share", {
      value: async (d: { files: File[] }) => void w.__shared.push(...d.files.map((f) => ({ name: f.name, size: f.size }))),
      configurable: true,
    });
  });
  const mobile = await phone.newPage();
  await mobile.goto("/recordings");
  await mobile.getByTestId("library-select").click();
  await mobile.getByTestId("library-item").click();
  await mobile.getByTestId("library-save").click();
  await mobile.getByTestId("library-share").click();
  const shared = await mobile.evaluate(() => (window as unknown as { __shared: { name: string; size: number }[] }).__shared);
  expect(shared).toHaveLength(1);
  expect(shared[0].size).toBeGreaterThan(100_000);
  await phone.close();
  await ctx.close();
});
