import { expect, test } from "@playwright/test";
import { hostedAdmin, signUp, useTestRoutine, username } from "./helpers";

/** Set types (warm-up / drop / failure) and the optional rest timer. Needs migration 0028. */
const ymd = (daysAgo: number) => {
  const d = new Date(Date.now() - daysAgo * 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

test("Flow AB: warm-ups pair with warm-ups and never count; rest timer counts down when turned on", async ({ page }) => {
  test.skip(!hostedAdmin(), "Needs hosted Supabase.");
  test.setTimeout(180_000);
  const db = hostedAdmin()!;
  const name = username("stype");
  await signUp(page, name);
  await page.setViewportSize({ width: 390, height: 844 });
  await useTestRoutine(page, "ul");

  // Last time: a 95 × 10 warm-up, then 185 × 5 twice.
  const uid = (await db.from("profiles").select("id").eq("username", name).single()).data!.id as string;
  const bench = (await db.from("exercises").select("id").eq("slug", "barbell-bench-press").single()).data!.id as string;
  const row = (set_number: number, weight: number, reps: number, set_type = "normal") => ({
    user_id: uid, exercise_id: bench, set_number, entered_weight: weight, entered_unit: "lb", weight_kg: weight * 0.45359237, reps, rir: null, set_type,
    score: weight * 0.45359237 * ((30 + reps) / 30), is_ranked: true, local_date: ymd(4), performed_at: new Date(Date.now() - 4 * 864e5).toISOString(), client_key: crypto.randomUUID(),
  });
  expect((await db.from("training_sets").insert([row(1, 95, 10, "warmup"), row(2, 185, 5), row(3, 185, 5)])).error).toBeNull();
  // The trigger keeps warm-ups out of rankings even when written directly.
  expect((await db.from("training_sets").select("is_ranked").eq("user_id", uid).eq("set_type", "warmup").single()).data!.is_ranked).toBe(false);

  // Rest timer on (Settings → Training).
  await page.goto("/settings?tab=training");
  await page.getByRole("button", { name: "1:00" }).click();
  await expect(page.getByRole("button", { name: "1:00" })).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(800);

  await page.goto("/training");
  await page.getByRole("navigation", { name: "Training days" }).getByRole("link", { name: /^Upper/ }).click();
  await page.getByRole("button", { name: "Start Upper" }).first().click();
  const card = page.locator("main section").filter({ has: page.getByRole("link", { name: "Barbell Bench Press", exact: true }) });

  // Mark the first row a warm-up: it becomes "W", hints from last time's warm-up; the next row is "Set 1" with last time's first working set.
  await card.getByRole("button", { name: /^Set 1: Normal set/ }).click();
  await page.getByRole("menuitemradio", { name: "Warm-up" }).click();
  await expect(card.getByRole("button", { name: /^Warm-up 1: Warm-up/ })).toBeVisible();
  await expect(card.getByLabel("Warm-up 1 reps")).toHaveAttribute("placeholder", "10");
  await expect(card.getByLabel("Set 1 reps")).toHaveAttribute("placeholder", "5");

  // A heavy warm-up gets no change tag; set 1 at 185 × 6 is "+1 rep".
  await card.getByLabel("Warm-up 1 weight (lb)").fill("135");
  await card.getByLabel("Warm-up 1 reps").fill("10");
  await card.getByLabel("Set 1 weight (lb)").fill("185");
  await card.getByLabel("Set 1 reps").fill("6");
  const setRow = (label: string) => card.locator("li").filter({ has: page.getByLabel(`${label} reps`) });
  await expect(setRow("Warm-up 1").getByTestId("set-improved")).toHaveCount(0);
  await expect(setRow("Set 1").getByTestId("set-improved")).toHaveText(/\+1 rep/);

  // The rest timer counts down after the set; +15 and Skip work.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const rest = page.getByTestId("rest-timer");
  await expect(rest).toBeVisible();
  await expect(rest).toContainText(/Rest\s*(0:5\d|1:00)/);
  await rest.getByRole("button", { name: "15 seconds more rest" }).click();
  await expect(rest).toContainText(/1:(0\d|1\d)/);
  await rest.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByTestId("set-timer")).toBeVisible();

  await page.waitForTimeout(800); // autosave
  await page.getByRole("button", { name: "End and save session" }).click();
  await expect(page).toHaveURL(/saved=/);
  const savedId = new URL(page.url()).searchParams.get("saved")!;

  // Saved: the warm-up is stored as one, never ranked; the working set pairs with last time's first working set.
  const saved = (await db.from("training_sets").select("set_number, set_type, is_ranked, reps").eq("session_id", savedId).order("set_number")).data!;
  expect(saved).toEqual([
    { set_number: 1, set_type: "warmup", is_ranked: false, reps: 10 },
    { set_number: 2, set_type: "normal", is_ranked: true, reps: 6 },
  ]);
  await page.goto(`/training/sessions/${savedId}`);
  const items = page.getByRole("listitem");
  await expect(items.filter({ hasText: "135 lb" })).toContainText("W");
  await expect(page.getByTestId("set-improved")).toHaveCount(1);
  await expect(items.filter({ has: page.getByTestId("set-improved") })).toContainText(/185 lb × 6.*\+1 rep/);

  // Exercise history: the warm-up is labelled and has no Submit link.
  await page.goto("/training/exercise/barbell-bench-press");
  const warmRow = page.getByRole("listitem").filter({ hasText: "135 lb × 10" });
  await expect(warmRow).toContainText("Warm-up");
  await expect(warmRow.getByRole("link", { name: "Submit" })).toHaveCount(0);
});
