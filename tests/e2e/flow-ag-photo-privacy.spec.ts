import { readFileSync } from "node:fs";
import { expect, test, type Browser } from "@playwright/test";
import { checkStagingTarget, guardInputs } from "../../scripts/staging-guard.mjs";
import { signUp, signedInClient, username } from "./helpers";

/** Flow AG — physique photos carry the viewer's username, and the clean file can't be fetched around the app. STAGING ONLY, like Flow AD. */
const guard = checkStagingTarget(guardInputs());
test.skip(process.env.COMMUNITY_E2E !== "1" || !guard.ok, `staging only: ${guard.reasons.join("; ") || "set COMMUNITY_E2E=1"}`);

const PHOTO = readFileSync(process.env.FIGS ? `${process.env.FIGS}/f1.jpg` : "tests/e2e/fixtures/photo-with-gps.jpg");

async function person(browser: Browser, base: string) {
  const page = await (await browser.newContext()).newPage();
  const name = username(base);
  await signUp(page, name);
  return { page, name, db: await signedInClient(name) };
}

test("other people's physique photos come with your name on them", async ({ browser }) => {
  const [own, view, view2] = await Promise.all([person(browser, "wm_own"), person(browser, "wm_view"), person(browser, "wm_two")]);
  const id = (await own.db.auth.getUser()).data.user!.id;
  const upload = async (bucket: string, file: string) => {
    const { error } = await own.db.storage.from(bucket).upload(`${id}/${file}`, PHOTO, { contentType: "image/jpeg" });
    expect(error).toBeNull();
    return `${id}/${file}`;
  };
  const uuid = () => crypto.randomUUID();

  const n = uuid();
  const progress = await upload("progress-photos", `${n}.jpg`);
  const small = await upload("progress-photos", `${n}-s.jpg`);
  const added = await own.db.rpc("add_progress_photo", { p_path: progress, p_width: 1200, p_height: 1600, p_pose: "front", p_taken_on: "2026-01-05", p_audience: "community", p_confirm_broad: true });
  expect(added.error).toBeNull();
  const post = async (category: string) => {
    const path = await upload("post-photos", `${uuid()}.jpg`);
    const r = await own.db.rpc("create_post", {
      p_client_id: uuid(), p_body: category, p_category: category, p_audience: "community", p_comments_enabled: true, p_confirm_broad: true, p_photos: [{ path, width: 1200, height: 1600 }],
    });
    expect(r.error).toBeNull();
    return path;
  };
  const [physique, form] = [await post("physique"), await post("form_check")];

  const get = async (p: typeof own, url: string, tag?: string) => {
    const r = await p.page.request.get(url, tag ? { headers: { "If-None-Match": tag } } : {});
    return { status: r.status(), tag: r.headers().etag, body: await r.body() };
  };
  for (const [url, marked] of [[`/photos/file/${progress}`, true], [`/photos/file/${small}`, true], [`/community/photo/${physique}`, true], [`/community/photo/${form}`, false]] as const) {
    const [mine, theirs, other] = await Promise.all([get(own, url), get(view, url), get(view2, url)]);
    expect([mine.status, theirs.status, other.status], url).toEqual([200, 200, 200]);
    expect(mine.body.equals(PHOTO), `${url}: yours is untouched`).toBe(true);
    expect(theirs.body.equals(PHOTO), url).toBe(!marked);
    // Different people, different marks. A clean copy already in a browser isn't good enough any more; your own marked one is.
    expect(theirs.body.equals(other.body), url).toBe(!marked);
    expect((await get(view, url, mine.tag)).status, url).toBe(marked ? 200 : 304);
    expect((await get(view, url, theirs.tag)).status, url).toBe(304);
    if (marked) expect((await get(view, url, other.tag)).status, url).toBe(200);
  }

  // Asking storage directly, signed in as a viewer: nothing. The owner still can.
  for (const [bucket, path] of [["progress-photos", progress], ["progress-photos", small], ["post-photos", physique]]) {
    expect((await view.db.storage.from(bucket).download(path)).data).toBeNull();
    expect((await view.db.storage.from(bucket).createSignedUrl(path, 60)).data).toBeNull();
    expect((await own.db.storage.from(bucket).download(path)).data).not.toBeNull();
  }

  if (process.env.SHOTS) {
    await view.page.goto(`/u/${own.name}`);
    await expect.poll(() => view.page.locator('[data-testid="photo-grid"] img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await view.page.screenshot({ path: `${process.env.SHOTS}/wm-profile.png` });
    await view.page.getByTestId("photo-grid").getByRole("link").first().click();
    await view.page.waitForURL(/\/photo\//);
    await expect.poll(() => view.page.locator("main img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(400);
    await view.page.screenshot({ path: `${process.env.SHOTS}/wm-photo.png` });
  }
});
