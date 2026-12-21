/**
 * Staging guard: every Community test script calls this before touching a database or a deployed app.
 *
 * It does NOT trust a variable that merely says "staging". The target must be the one Supabase project the
 * owner explicitly allow-listed (SBLIFT_STAGING_REF), and it must differ from every production project ref this
 * machine knows about:
 *   - supabase/.temp/project-ref (this repo's CLI is linked to production),
 *   - NEXT_PUBLIC_SUPABASE_URL in .env.local (the production-backed local setup),
 *   - SBLIFT_PRODUCTION_REF, if set.
 * If no production ref can be found at all, it refuses: it can't prove the target isn't production.
 * A deployed base URL (E2E_BASE_URL) must not be a production host.
 *
 *   node scripts/staging-guard.mjs        → prints "staging guard: OK (<ref>)" or the reasons, exits 1
 *
 * Nothing secret is printed: only project refs (public identifiers, part of the API URL) and host names.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const REF = /^[a-z0-9]{20}$/;
export const DEFAULT_PRODUCTION_HOSTS = ["liftrank-roan.vercel.app"];

/** The project ref in a Supabase API URL (https://<ref>.supabase.co), or null. */
export function refFromSupabaseUrl(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const m = u.hostname.match(/^([a-z0-9]{20})\.supabase\.(co|com|in)$/);
    return u.protocol === "https:" && m ? m[1] : null;
  } catch {
    return null;
  }
}

/** Every project ref mentioned in a Postgres connection string (direct host db.<ref>.supabase.co or pooler user postgres.<ref>). */
export function refsFromDbUrl(dbUrl) {
  if (!dbUrl) return [];
  try {
    const u = new URL(dbUrl);
    const refs = new Set();
    const host = u.hostname.match(/^db\.([a-z0-9]{20})\.supabase\.co$/);
    if (host) refs.add(host[1]);
    const user = decodeURIComponent(u.username).match(/^[a-z_]+\.([a-z0-9]{20})$/);
    if (user) refs.add(user[1]);
    return [...refs];
  } catch {
    return [];
  }
}

/**
 * Pure check. Returns { ok, ref, reasons }.
 * @param {{ allowedRef?: string, productionRefs: string[], supabaseUrl?: string, dbUrl?: string,
 *           baseUrl?: string, productionHosts?: string[] }} t
 */
export function checkStagingTarget(t) {
  const reasons = [];
  const allowed = (t.allowedRef ?? "").trim();
  const prod = [...new Set((t.productionRefs ?? []).filter((r) => REF.test(r)))];
  if (!REF.test(allowed)) reasons.push("SBLIFT_STAGING_REF is missing or isn't a 20-character project ref");
  if (prod.length === 0) reasons.push("no production project ref found to compare against; refusing (set SBLIFT_PRODUCTION_REF)");
  if (prod.includes(allowed)) reasons.push("SBLIFT_STAGING_REF is the production project");

  if (!t.supabaseUrl && !t.dbUrl) reasons.push("no target given (NEXT_PUBLIC_SUPABASE_URL or STAGING_DB_URL)");
  if (t.supabaseUrl) {
    const ref = refFromSupabaseUrl(t.supabaseUrl);
    if (!ref) reasons.push("NEXT_PUBLIC_SUPABASE_URL isn't an https://<ref>.supabase.co URL");
    else if (prod.includes(ref)) reasons.push("NEXT_PUBLIC_SUPABASE_URL points at production");
    else if (ref !== allowed) reasons.push("NEXT_PUBLIC_SUPABASE_URL isn't the allow-listed staging project");
  }
  if (t.dbUrl) {
    const refs = refsFromDbUrl(t.dbUrl);
    if (refs.length === 0) reasons.push("STAGING_DB_URL doesn't name a Supabase project (expected db.<ref>.supabase.co or user postgres.<ref>)");
    if (refs.some((r) => prod.includes(r))) reasons.push("STAGING_DB_URL points at production");
    else if (refs.some((r) => r !== allowed)) reasons.push("STAGING_DB_URL isn't the allow-listed staging project");
  }
  if (t.baseUrl) {
    let host = null;
    try { host = new URL(t.baseUrl).hostname; } catch { reasons.push("E2E_BASE_URL isn't a URL"); }
    const hosts = [...DEFAULT_PRODUCTION_HOSTS, ...(t.productionHosts ?? [])].map((h) => h.trim().toLowerCase()).filter(Boolean);
    if (host && hosts.includes(host.toLowerCase())) reasons.push("E2E_BASE_URL is a production host");
  }
  return { ok: reasons.length === 0, ref: allowed, reasons };
}

function readEnvFile(file, key) {
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, "utf8").split("\n").find((l) => l.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "") : undefined;
}

/** Collects the inputs from the environment and this checkout. */
/** `root`: the repository (scripts and tests run from it; no import.meta so CommonJS test runners can load this). */
export function guardInputs(env = process.env, root = process.cwd()) {
  const productionRefs = [];
  const linked = path.join(root, "supabase/.temp/project-ref");
  if (existsSync(linked)) productionRefs.push(readFileSync(linked, "utf8").trim());
  const localUrl = readEnvFile(path.join(root, ".env.local"), "NEXT_PUBLIC_SUPABASE_URL");
  const localRef = refFromSupabaseUrl(localUrl);
  if (localRef) productionRefs.push(localRef);
  if (env.SBLIFT_PRODUCTION_REF) productionRefs.push(env.SBLIFT_PRODUCTION_REF.trim());
  return {
    allowedRef: env.SBLIFT_STAGING_REF,
    productionRefs,
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    dbUrl: env.STAGING_DB_URL,
    baseUrl: env.E2E_BASE_URL,
    productionHosts: (env.SBLIFT_PRODUCTION_HOSTS ?? "").split(","),
  };
}

/** For scripts: exits the process unless the target is the allow-listed staging project. */
export function requireStaging(env = process.env) {
  const r = checkStagingTarget(guardInputs(env));
  if (!r.ok) {
    console.error("staging guard: REFUSED\n" + r.reasons.map((x) => `  - ${x}`).join("\n"));
    process.exit(1);
  }
  console.log(`staging guard: OK (${r.ref})`);
  return r.ref;
}

if (process.argv[1] && path.basename(process.argv[1]) === "staging-guard.mjs") requireStaging();
