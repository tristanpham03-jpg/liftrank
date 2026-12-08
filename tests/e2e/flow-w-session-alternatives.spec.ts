import { expect, test, type Page } from "@playwright/test";
import { hostedAdmin, signUp, username, useTestRoutine } from "./helpers";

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
  await useTestRoutine(page, "ul");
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
