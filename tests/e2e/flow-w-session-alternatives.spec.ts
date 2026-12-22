import { expect, test, type Page } from "@playwright/test";
import { hostedAdmin, signUp, username, useTestRoutine as pickTestRoutine } from "./helpers";

/**
 * Flow W: "Add alternative to routine…" during a workout shows the new choice in that workout straight away,
 * however many times it's used (regression: the routine's renumbered groups clashed with the workout's, and a
 * slot's options disappeared until the next workout).
 */
// iPhone-sized; E2E_WEBKIT=1 runs it in WebKit (Safari's engine, as in the installed app).
test.use({ viewport: { width: 390, height: 664 }, browserName: process.env.E2E_WEBKIT ? "webkit" : "chromium" });

const block = (p: Page, name: string) => p.locator("section").filter({ has: p.getByRole("link", { name, exact: true }) });
const choices = (p: Page, name: string) => block(p, name).getByRole("radiogroup", { name: "Choose one" });
const addAlternative = async (p: Page, to: string, query: string, pickName: RegExp, added: string) => {
  await block(p, to).getByRole("button", { name: `Options for ${to}` }).click();
  await p.getByRole("menuitem", { name: "Add alternative to routine…" }).click();
  await p.getByRole("dialog").getByLabel("Search exercises").fill(query);
  await p.getByRole("dialog").getByRole("button", { name: pickName }).first().click();
  await p.getByRole("alertdialog").getByRole("button", { name: "Add to routine" }).click();
  await expect(p.getByText(`${added} added as an alternative in your Upper routine.`)).toBeVisible();
};

test("Flow W: alternatives added during a workout show up in it right away", async ({ page }) => {
  test.setTimeout(120_000);
  const me = username("altw");
  await signUp(page, me);
  await pickTestRoutine(page, "ul");
  await page.getByRole("button", { name: "Start Upper" }).click();
  await expect(page.getByTestId("active-session")).toBeVisible();

  // A later exercise first, then an earlier one: the routine renumbers its groups in order.
  await addAlternative(page, "Chest-Supported Row", "seated cable row", /^Seated Cable Row/, "Seated Cable Row");
  await expect(choices(page, "Chest-Supported Row").getByRole("radio", { name: "Seated Cable Row" })).toBeVisible();
  await addAlternative(page, "Lat Pulldown", "pull-up", /^Pull-Up/, "Pull-Up");
  await expect(choices(page, "Lat Pulldown").getByRole("radio", { name: "Pull-Up" })).toBeVisible();
  // A second alternative to the first slot: both slots keep their own choices.
  await addAlternative(page, "Chest-Supported Row", "t-bar row", /^T-Bar Row/, "T-Bar Row");
  await expect(choices(page, "Chest-Supported Row").getByRole("radio", { name: "T-Bar Row" })).toBeVisible();
  await expect(choices(page, "Chest-Supported Row").getByRole("radio", { name: "Seated Cable Row" })).toBeVisible();
  await expect(choices(page, "Lat Pulldown").getByRole("radio", { name: "Pull-Up" })).toBeVisible();
  await expect(choices(page, "Lat Pulldown").getByRole("radio", { name: "T-Bar Row" })).toHaveCount(0);

  // Every alternative is saved in the routine, in its own group (regression: a later add saved over earlier ones).
  const db = hostedAdmin()!;
  const uid = (await db.from("profiles").select("id").eq("username", me).single()).data!.id as string;
  const day = (await db.from("training_days").select("id").eq("user_id", uid).eq("name", "Upper").single()).data!.id as string;
  const rows = (await db.from("training_day_exercises").select("alt_group, exercises(name)").eq("day_id", day).order("position")).data ?? [];
  const groups = new Map<number, string[]>();
  for (const r of rows) if (r.alt_group != null) groups.set(r.alt_group, [...(groups.get(r.alt_group) ?? []), (r.exercises as unknown as { name: string }).name]);
  expect([...groups.values()].map((g) => g.join(" | ")).sort()).toEqual(["Chest-Supported Row | Seated Cable Row | T-Bar Row", "Lat Pulldown | Pull-Up"]);

  // Picking the new choice switches the exercise in this workout.
  await choices(page, "Chest-Supported Row").getByRole("radio", { name: "T-Bar Row" }).click();
  await expect(block(page, "T-Bar Row")).toBeVisible();
  // And the workout still matches after a reload.
  await page.reload();
  await expect(choices(page, "T-Bar Row").getByRole("radio", { name: "Seated Cable Row" })).toBeVisible();
  await expect(choices(page, "Lat Pulldown").getByRole("radio", { name: "Pull-Up" })).toBeVisible();
});

/**
 * Starts Upper, types 8 reps and lets that autosave reach the server without its response reaching the page
 * (a slow connection), then types 9: the server is one save ahead of what the page knows, and 9 is only on the device.
 */
const editDuringSave = async (page: Page, me: string) => {
  await signUp(page, me);
  await pickTestRoutine(page, "ul");
  await page.getByRole("button", { name: "Start Upper" }).click();
  await expect(page.getByTestId("active-session")).toBeVisible();
  let landed = () => {};
  let held = false;
  let release = () => {};
  const answered = new Promise<void>((resolve) => (release = resolve));
  const saved = new Promise<void>((resolve) => (landed = resolve));
  await page.route("**/training", async (route) => {
    const req = route.request();
    if (held || req.method() !== "POST" || !req.postData()?.includes('"blocks"')) return route.fallback();
    held = true;
    const response = await route.fetch();
    landed(); // Not answered until release(). (Unrouting would send the request to the server a second time.)
    await answered;
    await route.fulfill({ response });
  });
  const reps = block(page, "Lat Pulldown").getByLabel("Set 1 reps");
  await reps.fill("8");
  await saved;
  await reps.fill("9");
  const db = hostedAdmin()!;
  const uid = (await db.from("profiles").select("id").eq("username", me).single()).data!.id as string;
  const row = async () => (await db.from("training_sessions").select("id, draft, draft_version").eq("user_id", uid).eq("status", "active").single()).data!;
  expect(JSON.stringify((await row()).draft)).toContain('"r":"8"');
  return { reps, row, db, release };
};

test("Flow W2: an edit made while a save is on its way survives a reload", async ({ page }) => {
  test.setTimeout(120_000);
  const { reps, row } = await editDuringSave(page, username("altr"));
  await page.reload();
  await expect(reps).toHaveValue("9");
  // It then reaches the server, without being mistaken for another device's change.
  await expect(page.getByTestId("sync-status")).toHaveText("Saved");
  await expect.poll(async () => JSON.stringify((await row()).draft)).toContain('"r":"9"');
});

test("Flow W3: another device's newer save isn't overwritten by an unsynced edit on reload", async ({ page }) => {
  test.setTimeout(120_000);
  const { reps, row, db } = await editDuringSave(page, username("alto"));
  const s = await row();
  const other = JSON.parse(JSON.stringify(s.draft).replace('"r":"8"', '"r":"12"'));
  const { error } = await db.from("training_sessions").update({ draft: { ...other, edit: { by: "another-device", n: 1 } }, draft_version: s.draft_version + 1 }).eq("id", s.id);
  expect(error).toBeNull();
  await page.reload();
  await expect(reps).toHaveValue("12");
  expect(JSON.stringify((await row()).draft)).toContain('"r":"12"');
});

test("Flow W4: leaving mid-save, coming back and typing again keeps the newest number", async ({ page }) => {
  test.setTimeout(120_000);
  const { reps, row, release } = await editDuringSave(page, username("altt"));
  await page.setViewportSize({ width: 390, height: 800 });
  await reps.blur(); // The tab bar hides while typing.
  const tab = (name: string) => page.locator("nav:visible").getByRole("link", { name, exact: true }).last();
  await tab("Progress").click();
  await expect(page).toHaveURL(/\/progress/);
  await tab("Train").click();
  await expect(reps).toHaveValue("9");
  await reps.fill("10");
  release(); // The first screen's save is answered only now.
  await expect.poll(async () => JSON.stringify((await row()).draft)).toContain('"r":"10"');
  await page.waitForTimeout(2500); // Longer than an autosave: nothing older may follow it.
  expect(JSON.stringify((await row()).draft)).toContain('"r":"10"');
  await page.reload();
  await expect(reps).toHaveValue("10");
});
