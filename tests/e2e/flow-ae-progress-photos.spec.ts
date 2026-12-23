import { expect, test, type Browser, type FileChooser, type Page } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { hostedAdmin, makeModerator, signUp, signedInClient, username } from "./helpers";

/**
 * Flow AE — progress photos: private until shared, checked on every request, gone when deleted; and Compare.
 * STAGING ONLY, like Flow AD (needs docs/community-v1/progress.sql applied there).
 */
const guard = checkStagingTarget(guardInputs());
test.skip(process.env.COMMUNITY_E2E !== "1" || !guard.ok, `staging only: ${guard.reasons.join("; ") || "set COMMUNITY_E2E=1"}`);
test.setTimeout(180_000);

const PHOTO = "tests/e2e/fixtures/photo-with-gps.jpg"; // 2400×1800, with GPS and camera details
const db = () => hostedAdmin()!;
const userId = async (name: string) => (await db().from("profiles").select("id").eq("username", name).single()).data!.id as string;
const stored = async (id: string) => ((await db().storage.from("progress-photos").list(id)).data ?? []).length;
const day = (ago: number) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
const width = (page: Page, sel: string) => page.locator(sel).first().evaluate((i: HTMLImageElement) => i.naturalWidth);
const GRID = '[data-testid="photo-grid"] img';

async function person(browser: Browser, base: string) {
  const page = await (await browser.newContext()).newPage();
  const name = username(base);
  await signUp(page, name);
  return { page, name };
}

async function choosePhoto(page: Page, file = PHOTO) {
  let chooser: FileChooser | undefined;
  await expect(async () => {
    [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 2000 }), page.getByRole("button", { name: "Choose a photo" }).click()]);
  }).toPass({ timeout: 15000 });
  await chooser!.setFiles(file);
  await expect(page.getByRole("img", { name: "Your photo" })).toBeVisible();
}

test("a progress photo is yours alone until you share it, and again when you stop", async ({ browser, request }) => {
  const a = await person(browser, "pp_own");
  const b = await person(browser, "pp_view");
  const aId = await userId(a.name);

  // No photos: the profile opens on Lifts. Adding one: Only you, today, unless changed.
  await a.page.goto(`/u/${a.name}`);
  await expect(a.page.getByRole("link", { name: "Lifts", exact: true })).toHaveAttribute("aria-current", "page");
  await a.page.getByRole("link", { name: "Add photo" }).click();
  await choosePhoto(a.page);
  await expect(a.page.getByRole("radio", { name: "Only you" })).toHaveAttribute("aria-checked", "true");
  await expect(a.page.getByLabel("Date taken")).not.toHaveValue("");
  // Beyond Friends needs an explicit yes.
  await a.page.getByRole("radio", { name: "Community" }).click();
  await expect(a.page.getByRole("button", { name: "Save photo" })).toBeDisabled();
  await a.page.getByRole("radio", { name: "Only you" }).click();
  await a.page.getByRole("button", { name: "Save photo" }).click();
  await expect(a.page).toHaveURL(new RegExp(`/u/${a.name}\\?tab=photos$`));
  await expect(a.page.getByRole("link", { name: /^Front, .*, Only you$/ })).toBeVisible();
  await expect.poll(() => width(a.page, GRID)).toBe(480); // the small copy
  expect(await stored(aId)).toBe(2);

  await a.page.getByTestId("photo-grid").getByRole("link").click();
  await expect(a.page.getByTestId("photo-audience")).toContainText("Only you");
  const photoUrl = a.page.url();
  const src = (await a.page.getByRole("img", { name: /^Front photo of/ }).getAttribute("src"))!;
  const small = src.replace(/\.(webp|jpg)$/, "-s.$1");
  const file = await (await a.page.request.get(src)).body();
  expect(file.length).toBeGreaterThan(1000);
  expect(file.includes("Exif") || file.includes("TestCamera")).toBe(false);

  // Someone else: no sign of it on the profile, by its page, or by its files.
  await b.page.goto(`/u/${a.name}`);
  await expect(b.page.getByRole("link", { name: "Lifts", exact: true })).toHaveAttribute("aria-current", "page");
  await b.page.goto(`/u/${a.name}?tab=photos`);
  await expect(b.page.getByText("No photos to show")).toBeVisible();
  expect((await b.page.goto(photoUrl))!.status()).toBe(404);
  for (const url of [src, small]) {
    expect((await b.page.request.get(url)).status()).toBe(404);
    expect((await request.get(url, { maxRedirects: 0 })).status()).toBe(404);
  }

  // Shared with Community, after saying yes: B sees it; signed out still doesn't, nor straight from storage.
  await a.page.getByRole("button", { name: "Change" }).click();
  await a.page.getByRole("radio", { name: "Community" }).click();
  await expect(a.page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await a.page.getByRole("checkbox").check();
  await a.page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(a.page.getByTestId("photo-audience")).toContainText("Community");
  await b.page.goto(`/u/${a.name}`);
  await expect(b.page.getByRole("link", { name: "Photos", exact: true })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => width(b.page, GRID)).toBe(480);
  await b.page.getByTestId("photo-grid").getByRole("link").click();
  await expect.poll(() => width(b.page, "main img")).toBe(1600);
  await expect(b.page.getByRole("button", { name: "Change" })).toHaveCount(0);
  expect((await request.get(src, { maxRedirects: 0 })).status()).toBe(404);
  const path = src.replace("/photos/file/", "");
  expect((await request.get(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/progress-photos/${path}`)).ok()).toBe(false);

  // Back to Only you: the address B already has stops working at once.
  await a.page.getByRole("button", { name: "Change" }).click();
  await a.page.getByRole("radio", { name: "Only you" }).click();
  await a.page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(a.page.getByTestId("photo-audience")).toContainText("Only you");
  for (const url of [src, small]) expect((await b.page.request.get(url)).status()).toBe(404);
  await b.page.goto(`/u/${a.name}`);
  await expect(b.page.getByTestId("photo-grid")).toHaveCount(0);

  // Deleted: gone for the owner too, files included.
  await a.page.getByRole("button", { name: "Delete photo" }).click();
  // Straight back to the profile: "not found" never shows on the way.
  await a.page.evaluate(() => {
    const w = window as unknown as { sawMissing: boolean };
    w.sawMissing = false;
    const missing = () => /not found|doesn.t exist|isn.t here/i.test(document.querySelector("main")?.textContent ?? "");
    new MutationObserver(() => (w.sawMissing ||= missing())).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await a.page.getByRole("alertdialog").getByRole("button", { name: "Delete photo" }).click();
  await expect(a.page.getByText("Add your first photo")).toBeVisible();
  expect(await a.page.evaluate(() => (window as unknown as { sawMissing: boolean }).sawMissing)).toBe(false);
  await expect(a.page).toHaveURL(new RegExp(`/u/${a.name}\\?tab=photos$`));
  expect((await a.page.request.get(src)).status()).toBe(404);
  expect(await stored(aId)).toBe(0);

  // A profile nobody can follow: Add friend leads, and there's one "…" menu, not two.
  expect((await db().from("profiles").update({ profile_visibility: "private" }).eq("id", aId)).error).toBeNull();
  await b.page.setViewportSize({ width: 320, height: 640 });
  await b.page.goto(`/u/${a.name}`);
  await expect(b.page.getByRole("button", { name: "Add friend" })).toBeVisible();
  await expect(b.page.getByRole("button", { name: "Follow", exact: true })).toHaveCount(0);
  await expect(b.page.getByRole("button", { name: `More options for @${a.name}` })).toHaveCount(1);
  if (process.env.SHOTS) await b.page.screenshot({ path: `${process.env.SHOTS}/private-320.png` });
});

/** Adds a photo as that person, through the same storage and database rules as the app. */
async function seedPhoto(name: string, takenOn: string, audience: string | null, pose = "front", file = PHOTO) {
  const { readFile } = await import("node:fs/promises");
  const client = await signedInClient(name);
  const path = `${await userId(name)}/${crypto.randomUUID()}.jpg`;
  const bytes = await readFile(file);
  for (const p of [path, path.replace(".jpg", "-s.jpg")]) {
    const { error } = await client.storage.from("progress-photos").upload(p, bytes, { contentType: "image/jpeg" });
    if (error) throw new Error(error.message);
  }
  const { data, error } = await client.rpc("add_progress_photo", { p_path: path, p_width: 900, p_height: 1200, p_pose: pose, p_taken_on: takenOn, p_audience: audience, p_confirm_broad: true });
  if (error) throw new Error(error.message);
  return data as string;
}

test("a reported photo can be removed by a moderator, and deleting an account deletes its photos", async ({ browser }) => {
  const g = await person(browser, "pp_gone");
  const m = await person(browser, "pp_mod");
  await makeModerator(m.name);
  const gId = await userId(g.name);
  const id = await seedPhoto(g.name, day(3), "community");

  await m.page.goto(`/u/${g.name}/photo/${id}`);
  await m.page.getByRole("button", { name: "Report photo" }).click();
  await m.page.getByRole("radio", { name: "Inappropriate" }).click();
  await m.page.getByRole("button", { name: "Send report" }).click();
  await expect(m.page.getByText("Thanks. A moderator will take a look.")).toBeVisible();
  await m.page.goto("/moderation");
  const card = m.page.getByTestId("report-review").filter({ hasText: `Progress photo by @${g.name}` });
  await expect.poll(() => card.getByRole("img", { name: "Reported photo 1" }).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await card.getByRole("button", { name: "Remove photo" }).click();
  await expect(m.page.getByText(`Progress photo by @${g.name}: remove photo: done.`)).toBeVisible();
  expect(await stored(gId)).toBe(0);
  expect((await m.page.goto(`/u/${g.name}/photo/${id}`))!.status()).toBe(404);

  await seedPhoto(g.name, day(1), null);
  expect(await stored(gId)).toBe(2);
  await g.page.goto("/settings?tab=account");
  await g.page.getByText("Delete account").click();
  await g.page.getByLabel("Type your username to confirm").fill(g.name);
  await g.page.getByRole("button", { name: "Permanently delete my account" }).click();
  await expect(g.page.getByText("Your account has been deleted.")).toBeVisible();
  expect(await stored(gId)).toBe(0);
});

test("Compare: two photos of a pose, and how training changed between them", async ({ browser }) => {
  const c = await person(browser, "pp_cmp");
  const uid = await userId(c.name);
  await c.page.goto("/photos/compare");
  await expect(c.page.getByText("Add two front photos to compare")).toBeVisible();

  await seedPhoto(c.name, day(300), null);
  await seedPhoto(c.name, day(10), null);
  await seedPhoto(c.name, day(0), null);
  await seedPhoto(c.name, day(0), null, "side");
  const { data: ex } = await db().from("exercises").select("id, slug").in("slug", ["barbell-back-squat"]);
  const squat = ex![0].id as string;
  const row = (ago: number, n: number, lb: number, set_type = "normal") => ({
    user_id: uid, exercise_id: squat, set_number: n, entered_weight: lb, entered_unit: "lb", weight_kg: lb * 0.45359237, reps: 1,
    score: lb * 0.45359237, is_ranked: set_type !== "warmup", set_type, local_date: day(ago), performed_at: new Date(Date.now() - ago * 864e5).toISOString(), client_key: crypto.randomUUID(),
  });
  // Eight squat sets in each four weeks; warm-ups and what's between the photos don't count.
  const rows = [row(340, 1, 95), row(305, 9, 400, "warmup"), row(150, 1, 315)];
  for (let i = 1; i <= 8; i++) rows.push(row(302, i, 160 + (i === 8 ? 2 : 0)));
  for (let i = 1; i <= 8; i++) rows.push(row(12, i, 230 + i), row(3, i, 185));
  expect((await db().from("training_sets").insert(rows)).error).toBeNull();

  await c.page.goto("/photos/compare");
  const change = c.page.getByTestId("training-change");
  await expect(change).toContainText(/Back Squat\s*162\s*238\s*lb/i);
  await expect(change).toContainText(/Quads\s*2\s*4/);
  await expect(c.page.getByRole("button", { name: /^Before, / })).toBeVisible();

  // Swap the older side for a photo ten days ago: too close together to compare training.
  await c.page.getByRole("button", { name: /^Before, / }).click();
  await c.page.getByRole("list", { name: "Your photos" }).getByRole("button").nth(1).click();
  await expect(c.page.getByText(/too close together to compare training/)).toBeVisible();
  await expect(c.page).toHaveURL(/a=.+&b=.+/);
  await c.page.reload();
  await expect(c.page.getByText(/too close together to compare training/)).toBeVisible();

  await c.page.getByRole("link", { name: "Side", exact: true }).click();
  await expect(c.page.getByText("Add another side photo to compare")).toBeVisible();
  // Compare is your own photos only: there's no way to ask for anyone else's.
  const other = await person(browser, "pp_view2");
  await other.page.goto("/photos/compare?pose=front");
  await expect(other.page.getByText("Add two front photos to compare")).toBeVisible();
});

// Screens for a person to look at: SHOTS=<dir> FIGS=<dir of f0…fN.jpg>.
test("screens", async ({ browser }) => {
  const [shots, figs] = [process.env.SHOTS, process.env.FIGS];
  test.skip(!shots || !figs, "only when asked for");
  const s = await person(browser, "pp_shot");
  const v = await person(browser, "pp_shot2");
  const uid = await userId(s.name);
  await db().from("profiles").update({ display_name: "Maya", bio: "Third year lifting. Mostly legs and back." }).eq("id", uid);
  const list: [number, number, string, string | null][] = [[0, 1, "front", "community"], [1, 1, "back", null], [2, 37, "side", null], [3, 71, "front", "community"], [4, 107, "back", null], [5, 156, "front", "community"], [6, 220, "side", null], [7, 248, "back", "community"], [8, 296, "front", "community"]];
  const { existsSync } = await import("node:fs");
  for (const [i, ago, pose, who] of list) if (existsSync(`${figs}/f${i}.jpg`)) await seedPhoto(s.name, day(ago), who, pose, `${figs}/f${i}.jpg`);
  const slugs = { "barbell-back-squat": [162, 239, 7, 12], "romanian-deadlift": [148, 210, 4, 6], "lat-pulldown": [104, 141, 9, 12], "lateral-raise": [15, 25, 4, 9] };
  const { data: ex } = await db().from("exercises").select("id, slug").in("slug", Object.keys(slugs));
  const rows = [];
  for (const e of ex!) {
    const [from, to, n1, n2] = slugs[e.slug as keyof typeof slugs];
    for (const [ago, lb, n] of [[322, from - 5, n1], [310, from, n1], [303, from, n1], [298, from, n1], [20, to - 5, n2], [14, to, n2], [8, to, n2], [2, to, n2]])
      for (let i = 1; i <= n; i++)
        rows.push({ user_id: uid, exercise_id: e.id, set_number: i, entered_weight: lb, entered_unit: "lb", weight_kg: lb * 0.45359237, reps: 1, score: lb * 0.45359237, is_ranked: true, local_date: day(ago), performed_at: new Date(Date.now() - ago * 864e5).toISOString(), client_key: crypto.randomUUID() });
  }
  expect((await db().from("training_sets").insert(rows)).error).toBeNull();
  const settle = async (p: Page) => {
    await p.waitForLoadState("networkidle");
    await expect.poll(() => p.locator("main img").evaluateAll((l) => l.every((i) => (i as HTMLImageElement).complete))).toBe(true);
  };
  for (const [w, h, scheme] of [[390, 844, "light"], [320, 640, "light"], [390, 844, "dark"]] as const) {
    for (const p of [s.page, v.page]) {
      await p.setViewportSize({ width: w, height: h });
      await p.goto(`/community?look=${scheme}`);
      await expect(p.locator("html")).toHaveAttribute("data-look", scheme);
    }
    const tag = `${w}-${scheme}`;
    const snap = async (p: Page, url: string, name: string) => {
      await p.goto(url);
      await settle(p);
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} ${tag} scrolls sideways`).toBeLessThanOrEqual(0);
      await p.screenshot({ path: `${shots}/${name}-${tag}.png`, fullPage: false });
    };
    await snap(s.page, `/u/${s.name}`, "own");
    await snap(v.page, `/u/${s.name}`, "visit");
    await snap(s.page, "/photos/compare", "compare");
    await s.page.screenshot({ path: `${shots}/compare-full-${tag}.png`, fullPage: true });
    await s.page.goto(`/u/${s.name}?tab=photos`);
    await s.page.getByTestId("photo-grid").getByRole("link").nth(1).click();
    await expect(s.page.getByTestId("photo-audience")).toBeVisible();
    await settle(s.page);
    await s.page.screenshot({ path: `${shots}/photo-${tag}.png` });
    await s.page.getByRole("button", { name: "Change" }).click();
    await s.page.getByRole("radio", { name: "Community" }).click();
    await s.page.screenshot({ path: `${shots}/edit-${tag}.png`, fullPage: true });
    await s.page.goto("/photos/new");
    await s.page.getByRole("button", { name: "Choose a photo" }).waitFor();
    await s.page.screenshot({ path: `${shots}/empty-${tag}.png` });
    await choosePhoto(s.page, `${figs}/f3.jpg`);
    await s.page.screenshot({ path: `${shots}/new-${tag}.png`, fullPage: true });
    await snap(s.page, `/u/${s.name}?tab=lifts`, "lifts");
    await snap(s.page, `/u/${s.name}?tab=posts`, "posts");
  }
});
