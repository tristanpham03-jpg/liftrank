/**
 * Runs the Community Milestone 1 SQL and its access-control test on the STAGING database, inside one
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
const files = ["docs/community-v1/milestone1.sql", "docs/community-v1/milestone1.test.sql"];
const client = new pg.Client({ connectionString: process.env.STAGING_DB_URL, ssl: { rejectUnauthorized: false } });
const notices = [];
client.on("notice", (n) => notices.push(n.message));

let failed = false;
await client.connect();
try {
  await client.query("begin");
  await client.query("set local statement_timeout = '120s'");
  for (const f of files) {
    try {
      await client.query(readFileSync(path.join(root, f), "utf8"));
      console.log(`ran ${f}`);
    } catch (e) {
      failed = true;
      console.error(`FAILED in ${f}: ${e.message}${e.position ? ` (at character ${e.position})` : ""}`);
      break;
    }
  }
} finally {
  await client.query("rollback").catch(() => {});
  await client.end();
  console.log("rolled back: nothing applied");
}
for (const n of notices) console.log(`notice: ${n}`);
if (failed || !notices.includes("milestone1: all passed")) process.exit(1);
console.log("PASS");
