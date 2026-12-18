import { expect, test } from "@playwright/test";
import { hostedAdmin, signUp, useTestRoutine, username } from "./helpers";

/** During a workout: a green arrow on sets that beat last time, and a floating "current session" pill on every other page. */
const ymd = (daysAgo: number) => {
  const d = new Date(Date.now() - daysAgo * 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

test("Flow Z: improved-set arrow and the floating current-session pill", async ({ page }) => {
  test.skip(!hostedAdmin(), "Needs hosted Supabase.");
  test.setTimeout(180_000);
  const db = hostedAdmin()!;
  const name = username("pill");
  await signUp(page, name);
  await page.setViewportSize({ width: 390, height: 844 });
  await useTestRoutine(page, "ul");

  // Last time: bench 185 × 5 and 185 × 5.
  const uid = (await db.from("profiles").select("id").eq("username", name).single()).data!.id as string;
  const bench = (await db.from("exercises").select("id").eq("slug", "barbell-bench-press").single()).data!.id as string;
  const row = (set_number: number) => ({
    user_id: uid, exercise_id: bench, set_number, entered_weight: 185, entered_unit: "lb", weight_kg: 185 * 0.45359237, reps: 5, rir: null,
    score: 185 * 0.45359237 * (35 / 30), is_ranked: true, local_date: ymd(4), performed_at: new Date(Date.now() - 4 * 864e5).toISOString(), client_key: crypto.randomUUID(),
  });
  expect((await db.from("training_sets").insert([row(1), row(2)])).error).toBeNull();

  await page.goto("/training");
  await page.getByRole("navigation", { name: "Training days" }).getByRole("link", { name: /^Upper/ }).click();
  await page.getByRole("button", { name: "Start Upper" }).first().click();
  const card = page.locator("main section").filter({ has: page.getByRole("link", { name: "Barbell Bench Press", exact: true }) });

  // 1. What went up, in words: follows edits; heavier with fewer reps shows both; lighter and worse shows nothing.
  const setRow = (n: number) => card.locator("li").filter({ has: page.getByLabel(`Set ${n} reps`) });
  await card.getByLabel("Set 1 weight (lb)").fill("195");
  await card.getByLabel("Set 1 reps").fill("5");
  await card.getByLabel("Set 2 weight (lb)").fill("185");
  await card.getByLabel("Set 2 reps").fill("5");
  await expect(setRow(1).getByTestId("set-improved")).toHaveText(/\+10 lb/);
  await expect(setRow(2).getByTestId("set-improved")).toHaveCount(0); // matching isn't beating
  await card.getByLabel("Set 2 reps").fill("6");
  await expect(setRow(2).getByTestId("set-improved")).toHaveText(/\+1 rep/);
  await card.getByLabel("Set 1 reps").fill("3");
  await expect(setRow(1).getByTestId("set-improved")).toHaveText(/\+10 lb.*−2 reps/);
  await card.getByLabel("Set 1 weight (lb)").fill("135"); // lighter and worse
  await expect(setRow(1).getByTestId("set-improved")).toHaveCount(0);
  await page.waitForTimeout(800); // autosave
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); // keyboard down: the tab bar comes back

  // 2. No pill on the workout itself; on every other page, with the day and progress; tap to come back.
  await expect(page.getByTestId("session-pill")).toHaveCount(0);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" }).click();
  const pill = page.getByTestId("session-pill");
  await expect(pill).toBeVisible();
  await expect(pill).toContainText("Upper");
  await expect(pill).toContainText("2/");
  await expect(pill).not.toContainText("0:00"); // elapsed since Start, not since the app loaded
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Leaderboards" }).click();
  await expect(pill).toBeVisible();
  // A page with its own pinned button (Submit lift) keeps that spot: no pill there.
  await page.goto("/lift/new");
  await expect(page.getByRole("button", { name: "Submit lift" })).toBeVisible();
  await expect(pill).toBeHidden();
  // A full load (server-seeded) shows it too.
  await page.goto("/friends");
  await expect(pill).toContainText("Upper");
  await pill.click();
  await expect(page).toHaveURL(/\/training$/);
  await expect(page.getByRole("button", { name: "End and save session" })).toBeVisible();

  // 3. Saved: the pill is gone everywhere.
  await page.getByRole("button", { name: "End and save session" }).click();
  await expect(page).toHaveURL(/saved=/);
  // 4. The saved workout's page tags the same set (185 × 6 is +1 rep on 185 × 5; 135 × 3 gets nothing).
  const savedId = new URL(page.url()).searchParams.get("saved");
  await page.goto(`/training/sessions/${savedId}`);
  await expect(page.getByTestId("set-improved")).toHaveCount(1);
  await expect(page.getByRole("listitem").filter({ has: page.getByTestId("set-improved") })).toContainText(/185 lb × 6.*\+1 rep/);
  await page.goto("/training");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/progress$/);
  await expect(page.getByTestId("session-pill")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("session-pill")).toHaveCount(0);
});
