import { expect, test } from "@playwright/test";
import { hostedAdmin, signUp, username, useTestRoutine } from "./helpers";

const db = () => hostedAdmin()!;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const shot = process.env.E2E_SHOTS;

/**
 * Flow X: Training shows this week's sets per muscle group (and last week's),
 * each group opens to its muscles, and Progress shows consistency, sets per
 * week and the same breakdown. Seeded sets, so the numbers are exact.
 */
test("Flow X: weekly volume per muscle group on Training and Progress", async ({ browser }) => {
  test.skip(!hostedAdmin(), "Needs hosted Supabase.");
  test.setTimeout(150_000);
  const name = username("volx");
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signUp(page, name);
  await useTestRoutine(page, "ul");
  const uid = (await db().from("profiles").select("id").eq("username", name).single()).data!.id as string;
  const ids = new Map(((await db().from("exercises").select("id, slug").in("slug", ["barbell-bench-press", "lat-pulldown", "ez-bar-curl", "barbell-back-squat"])).data ?? []).map((e) => [e.slug as string, e.id as string]));
  const now = new Date();
  // Seed into the same calendar week as today (Monday start), so the test holds on any weekday.
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const at = (d: Date, days: number) => new Date(d.getTime() + days * 864e5);
  const rows = (slug: string, day: Date, n: number) =>
    Array.from({ length: n }, (_, i) => ({ user_id: uid, exercise_id: ids.get(slug)!, set_number: i + 1, entered_weight: 100, entered_unit: "lb", weight_kg: 45.36, reps: 8, score: 50, is_ranked: true, local_date: ymd(day), performed_at: day.toISOString(), client_key: crypto.randomUUID() }));
  const { error } = await db()
    .from("training_sets")
    .insert([
      ...rows("barbell-bench-press", monday, 3),
      ...rows("lat-pulldown", monday, 2),
      ...rows("ez-bar-curl", monday, 2),
      ...rows("barbell-bench-press", at(monday, -7), 2),
      ...rows("barbell-back-squat", at(monday, -21), 4),
    ]);
  expect(error).toBeNull();

  // Volume lives on Home (/progress), not Training.
  await page.goto("/training");
  await expect(page.getByTestId("training-header")).toBeVisible();
  await expect(page.getByRole("region", { name: "Weekly volume" })).toHaveCount(0);

  await page.goto("/progress");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Welcome, ${name}`);
  await expect(page.getByRole("region", { name: "Activity" })).toBeVisible();
  await expect(page.getByTestId("next-workout")).toContainText("Up next");
  await expect(page.getByRole("region", { name: "Consistency" })).toContainText(/training days? this month/);
  const trend = page.getByRole("region", { name: "Sets per week" });
  await expect(trend.getByRole("listitem")).toHaveCount(8);
  await expect(trend.getByRole("listitem").last()).toHaveAttribute("aria-label", /: 7 sets so far$/);

  const vol = page.getByRole("region", { name: "Weekly volume" });
  await expect(vol).toContainText("7 sets logged so far");
  await expect(vol).toContainText("vs same point last week"); // never a whole week vs a week in progress
  const chest = vol.getByRole("button", { name: /^Chest/ }).first(); // the group (its muscle "Chest" follows when open)
  await expect(chest).toContainText("3");
  await expect(chest).toContainText("+1"); // 2 chest sets the week before
  await chest.click();
  await expect(chest).toHaveAttribute("aria-expanded", "true");
  await vol.getByRole("button", { name: /^Arms/ }).click();
  await expect(vol.getByRole("list", { name: "Chest muscles" })).toBeHidden(); // one group open at a time
  const arms = vol.getByRole("list", { name: "Arms muscles" });
  const biceps = arms.getByRole("button", { name: /^Biceps/ });
  await expect(biceps).toContainText("3"); // 2 curls + ½ × 2 pulldowns
  await expect(arms.getByRole("button", { name: /^Triceps/ })).toContainText("1.5"); // ½ × 3 bench
  await biceps.click();
  const from = vol.getByRole("list", { name: "Sets counted for Biceps" });
  await expect(from.getByRole("listitem")).toHaveText([/EZ-Bar Curl\s*2 sets × 1\s*2/, /Lat Pulldown\s*2 sets × ½\s*1/]);
  if (shot) await vol.screenshot({ path: `${shot}/volume-home.png` });

  await vol.getByRole("radio", { name: "Last week" }).click();
  await expect(vol).toContainText("2 sets");
  if (shot) await page.screenshot({ path: `${shot}/progress-full.png`, fullPage: true });

  // Appearance (lib/looks.ts): ?look= / ?accent= switch this device and are remembered; Settings shows and changes them.
  const html = page.locator("html");
  await page.goto("/progress?look=dark");
  await expect(html).toHaveAttribute("data-look", "dark");
  await page.goto("/settings?tab=app&look=light&accent=terracotta");
  await expect(html).toHaveAttribute("data-look", "light");
  await expect(html).toHaveAttribute("data-accent", "terracotta");
  await expect(page.getByRole("radio", { name: "Terracotta" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Sage" }).click();
  await expect(html).toHaveAttribute("data-accent", "sage");
  await page.goto("/settings?tab=app"); // no ?accent= this time: the saved choice
  await expect(html).toHaveAttribute("data-accent", "sage");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim().toLowerCase())).toBe("#2f5d50");
  await page.getByRole("radio", { name: /^Dark/ }).click();
  await expect(html).toHaveAttribute("data-look", "dark");
  if (shot) {
    for (const [look, accent] of [["light", "sage"], ["light", "terracotta"], ["light", "cobalt"], ["dark", "sage"]]) {
      for (const path of ["/training", "/progress", "/leaderboards", "/settings", "/friends", "/profile"]) {
        await page.goto(`${path}?look=${look}&accent=${accent}`);
        await page.waitForLoadState("networkidle");
        await page.screenshot({ path: `${shot}/ap-${look}-${accent}${path.replace("/", "-")}.png` });
      }
    }
  }
  await page.goto("/training?look=light&accent=sage");
  if (shot) {
    await page.getByRole("button", { name: "Start Upper" }).click();
    await expect(page.getByTestId("active-session")).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${shot}/ap-light-sage-session.png`, fullPage: true });
  }
  await ctx.close();
});
