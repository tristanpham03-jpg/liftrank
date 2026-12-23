import { expect, test, type Browser, type Page } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { hostedAdmin, signUp, username } from "./helpers";

/** Flow AH — SBL near me: nobody is listed until they ask, and only as they chose. STAGING ONLY, like Flow AD. */
const guard = checkStagingTarget(guardInputs());
test.skip(process.env.COMMUNITY_E2E !== "1" || !guard.ok, `staging only: ${guard.reasons.join("; ") || "set COMMUNITY_E2E=1"}`);

async function person(browser: Browser, base: string) {
  const page = await (await browser.newContext()).newPage();
  const name = username(base);
  await signUp(page, name);
  return { page, name };
}
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

test("opt in, choose what shows, and disappear again", async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, "nm_a"), person(browser, "nm_b")]);
  const admin = hostedAdmin()!;
  const id = async (n: string) => (await admin.from("profiles").select("id").eq("username", n).single()).data!.id as string;
  const [aId, bId] = [await id(a.name), await id(b.name)];
  // Nothing like the gym names other flows search for at the same time (search_gyms also finds near spellings).
  const [one, two] = [`Kwvbjx ${a.name.slice(-3)}`, `Quoffle ${a.name.slice(-3)}`];
  const city = `Zed ${a.name.slice(-6)}`;
  const gym = async (name: string, latitude: number) =>
    (await admin.from("gyms").insert({ name, city, region: "CA", country: "Testland", status: "approved", latitude, longitude: 10, submitted_by: aId }).select("id").single()).data!.id as string;
  const [g1, g2] = [await gym(one, 10), await gym(two, 10.05)];
  try {
    // No gym: told what's missing, and can still look around.
    await b.page.goto("/community/people");
    await b.page.getByRole("link", { name: "SBL near me" }).click();
    await expect(b.page.getByRole("link", { name: "Add your gym" })).toBeVisible();
    await b.page.getByLabel("Search gyms").fill(one);
    await b.page.getByRole("link", { name: new RegExp(one) }).click();
    await expect(b.page.getByText("Nobody here yet")).toBeVisible();

    await admin.from("profiles").update({ primary_gym_id: g1 }).eq("id", aId);
    await admin.from("profiles").update({ primary_gym_id: g2 }).eq("id", bId);
    await a.page.goto("/community/near");
    await expect(a.page.getByTestId("near-explain")).toContainText("Off. Nobody finds you here.");
    await b.page.reload();
    await expect(b.page.getByText("Nobody here yet")).toBeVisible();

    // A turns it on: found at the gym. Only the city: still found, but not at the gym.
    await a.page.getByLabel("Show me here").click();
    await expect(a.page.getByTestId("near-explain")).toContainText(`training at ${one}, ${city}`);
    await expect(a.page.getByRole("radio", { name: "Only my city" })).toBeEnabled();
    await b.page.reload();
    await expect(b.page.getByRole("heading", { name: `At ${one}` })).toBeVisible();
    await expect(b.page.getByTestId("person").filter({ hasText: `@${a.name}` })).toBeVisible();
    await a.page.getByRole("radio", { name: "Only my city" }).click();
    await expect(a.page.getByTestId("near-explain")).toContainText(`being in ${city}`);
    await expect(a.page.getByRole("radio", { name: "My gym" })).toBeEnabled();
    await shot(a.page, "near-mine");
    await b.page.reload();
    const card = b.page.getByTestId("person").filter({ hasText: `@${a.name}` });
    await expect(b.page.getByRole("heading", { name: `Elsewhere in ${city}` })).toBeVisible();
    await expect(card).not.toContainText("Kwvbjx");
    await shot(b.page, "near-found");
    await b.page.setViewportSize({ width: 320, height: 640 });
    expect(await b.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await shot(b.page, "near-320");

    // Off again: gone.
    await a.page.getByLabel("Show me here").click();
    await expect(a.page.getByTestId("near-explain")).toContainText("Off.");
    await expect(a.page.getByLabel("Show me here")).toBeEnabled();
    await b.page.reload();
    await expect(b.page.getByText("Nobody here yet")).toBeVisible();
  } finally {
    await admin.from("profiles").update({ primary_gym_id: null }).in("id", [aId, bId]);
    await admin.from("gyms").delete().in("id", [g1, g2]);
  }
});
