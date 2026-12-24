/**
 * Runs the Community SQL (Milestone 1, photos) and its access-control tests on the STAGING database, inside one
 * transaction that is always rolled back: nothing is applied, even on staging.
 *
 *   node --env-file=.env.staging.local scripts/staging-sql-test.mjs
 *
 * Needs SBLIFT_STAGING_REF and STAGING_DB_URL (the staging project's connection string; keep it in the ignored
 * .env.staging.local, never in chat). The staging guard refuses production and anything not allow-listed.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { requireStaging } from "./staging-guard.mjs";

requireStaging({ ...process.env, NEXT_PUBLIC_SUPABASE_URL: undefined });

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = "docs/community-v1/";
// Each schema file runs only if this database doesn't have it yet (its table or function exists); every test always runs, each from a clean slate.
const schemas = [["milestone1.sql", "public.posts"], ["photos.sql", "public.post_photos"], ["progress.sql", "public.progress_photos"], ["people.sql", "public.find_people"], ["near_me.sql", "public.near_me"], ["messages.sql", "public.messages"], ["push.sql", "public.push_subscriptions"], ["push_activity.sql", "public.push_log"], ["likes_badges.sql", "public.post_likes"],
  // Catalog rows only, safe to repeat: always run.
  ["pin_plate.sql", null]];
const tests = [["milestone1.test.sql", "milestone1: all passed"], ["photos.test.sql", "photos: all passed"], ["progress.test.sql", "progress: all passed"], ["people.test.sql", "people: all passed"], ["near_me.test.sql", "near_me: all passed"], ["messages.test.sql", "messages: all passed"], ["push.test.sql", "push: all passed"], ["push_activity.test.sql", "push_activity: all passed"], ["likes_badges.test.sql", "likes_badges: all passed"], ["pin_plate.test.sql", "pin_plate: all passed"]];
const client = new pg.Client({ connectionString: process.env.STAGING_DB_URL, ssl: { rejectUnauthorized: false } });
const notices = [];
client.on("notice", (n) => notices.push(n.message));

let failed = false;
await client.connect();
try {
  await client.query("begin");
  await client.query("set local statement_timeout = '120s'");
  const run = async (f) => {
    try {
      await client.query(readFileSync(path.join(root, DIR + f), "utf8"));
      console.log(`ran ${f}`);
    } catch (e) {
      failed = true;
      console.error(`FAILED in ${f}: ${e.message}${e.position ? ` (at character ${e.position})` : ""}`);
    }
  };
  for (const [f, marker] of schemas) {
    const { rows } = await client.query("select to_regclass($1) is not null or to_regproc($1) is not null as there", [marker]);
    if (rows[0].there) console.log(`${f}: already applied here`);
    else if (!failed) await run(f);
  }
  if (!failed) {
    for (const [f] of tests) {
      await client.query("savepoint t");
      await run(f);
      await client.query("rollback to savepoint t");
    }
  }
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
  console.log("rolled back: nothing applied");
}
for (const n of notices) console.log(`notice: ${n}`);
if (failed || !tests.every(([, ok]) => notices.includes(ok))) process.exit(1);
console.log("PASS");
