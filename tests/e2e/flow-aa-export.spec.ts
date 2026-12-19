import { expect, test } from "@playwright/test";
import { hostedAdmin, signUp, username } from "./helpers";

/** Settings → Account → Your data: a CSV of your own workout sets (only yours), and of your leaderboard lifts. */
test("Flow AA: export your workouts and lifts as CSV", async ({ page, playwright, baseURL }) => {
  test.skip(!hostedAdmin(), "Needs hosted Supabase.");
  test.setTimeout(120_000);
  const db = hostedAdmin()!;
  const name = username("expo");
  await signUp(page, name);
  const uid = (await db.from("profiles").select("id").eq("username", name).single()).data!.id as string;

  // Someone else's sets must never show up in my file.
  const other = username("expob");
  const { data: created, error: createErr } = await db.auth.admin.createUser({ email: `${other}@example.com`, password: crypto.randomUUID(), email_confirm: true });
  expect(createErr).toBeNull();
  await db.from("profiles").update({ username: other }).eq("id", created.user!.id);

  const ex = async (slug: string) => (await db.from("exercises").select("id").eq("slug", slug).single()).data!.id as string;
  const bench = await ex("barbell-bench-press");
  const set = (user_id: string, set_number: number, weight: number, reps: number) => ({
    user_id, exercise_id: bench, set_number, entered_weight: weight, entered_unit: "lb", weight_kg: weight * 0.45359237, reps, rir: 2,
    score: weight * 0.45359237 * ((30 + reps) / 30), is_ranked: true, local_date: "2026-12-01", performed_at: "2026-12-01T18:00:00Z", client_key: crypto.randomUUID(),
  });
  expect((await db.from("training_sets").insert([set(uid, 1, 185, 5), set(uid, 2, 195, 3), set(created.user!.id, 1, 405, 1)])).error).toBeNull();

  await page.goto("/settings?tab=account");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-workouts").click()]);
  expect(download.suggestedFilename()).toMatch(/^SBLift-workouts-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = (await (await download.createReadStream()).toArray()).join("");
  const lines = csv.replace(/^\uFEFF/, "").trim().split("\r\n");
  expect(lines[0]).toBe("Date,Workout,Exercise,Set,Set type,Side,Weight,Unit,Weight (kg),Reps,RIR,Workout notes,Exercise notes");
  expect(lines).toHaveLength(3);
  expect(lines[1]).toBe("2026-12-01,,Barbell Bench Press,1,Normal,,185,lb,83.91,5,2,,");
  expect(lines[2]).toContain(",195,lb,");
  expect(csv).not.toContain("405");

  const [liftFile] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-lifts").click()]);
  const liftCsv = (await (await liftFile.createReadStream()).toArray()).join("");
  expect(liftCsv.replace(/^\uFEFF/, "").trim()).toBe("Performed at (UTC),Exercise,Weight,Unit,Weight (kg),Reps,Visibility,Verification,Notes");

  // Signed out: no file.
  const anon = await playwright.request.newContext({ baseURL });
  const res = await anon.get("/settings/export?kind=workouts", { maxRedirects: 0 });
  expect(res.status()).not.toBe(200);
  expect(await res.text()).not.toContain("Barbell Bench Press");
  await anon.dispose();
});
