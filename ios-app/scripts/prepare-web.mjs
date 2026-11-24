// Builds www/ (Capacitor's web root) from web-src/, filling in the site the app loads.
// SBLIFT_URL overrides it for testing (a preview deployment or a local server).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const site = (process.env.SBLIFT_URL ?? "https://liftrank-roan.vercel.app").replace(/\/+$/, "");
if (!/^https?:\/\/[^/\s"'<>]+$/.test(site)) throw new Error(`SBLIFT_URL must be an origin like https://example.com (got ${site})`);
const root = path.dirname(new URL(import.meta.url).pathname);
const src = path.join(root, "..", "web-src"), out = path.join(root, "..", "www");
mkdirSync(out, { recursive: true });
for (const f of readdirSync(src)) writeFileSync(path.join(out, f), readFileSync(path.join(src, f), "utf8").replaceAll("__SBLIFT_SITE__", site));
console.log(`www/ prepared for ${site}`);
