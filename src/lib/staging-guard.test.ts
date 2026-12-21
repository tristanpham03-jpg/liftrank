import { describe, expect, it } from "vitest";
import { checkStagingTarget, refFromSupabaseUrl, refsFromDbUrl } from "../../scripts/staging-guard.mjs";

const PROD = "aaaaaaaaaaaaaaaaaaaa";
const STAGE = "bbbbbbbbbbbbbbbbbbbb";
const OTHER = "cccccccccccccccccccc";
const url = (ref: string) => `https://${ref}.supabase.co`;

describe("staging guard", () => {
  it("accepts only the allow-listed staging project", () => {
    expect(checkStagingTarget({ allowedRef: STAGE, productionRefs: [PROD], supabaseUrl: url(STAGE) }).ok).toBe(true);
    expect(checkStagingTarget({ allowedRef: STAGE, productionRefs: [PROD], supabaseUrl: url(OTHER) }).ok).toBe(false);
  });

  it("refuses production, even when it is allow-listed or named 'staging'", () => {
    expect(checkStagingTarget({ allowedRef: STAGE, productionRefs: [PROD], supabaseUrl: url(PROD) }).reasons)
      .toContain("NEXT_PUBLIC_SUPABASE_URL points at production");
    expect(checkStagingTarget({ allowedRef: PROD, productionRefs: [PROD], supabaseUrl: url(PROD) }).reasons)
      .toContain("SBLIFT_STAGING_REF is the production project");
  });

  it("refuses when it can't tell what production is", () => {
    expect(checkStagingTarget({ allowedRef: STAGE, productionRefs: [], supabaseUrl: url(STAGE) }).ok).toBe(false);
  });

  it("refuses a missing or malformed allow-list and a missing target", () => {
    expect(checkStagingTarget({ allowedRef: "staging", productionRefs: [PROD], supabaseUrl: url(STAGE) }).ok).toBe(false);
    expect(checkStagingTarget({ allowedRef: STAGE, productionRefs: [PROD] }).ok).toBe(false);
  });

  it("checks database URLs by host and pooler user", () => {
    expect(refsFromDbUrl(`postgresql://postgres.${STAGE}:x@aws-0-us-west-1.pooler.supabase.com:6543/postgres`)).toEqual([STAGE]);
    expect(refsFromDbUrl(`postgresql://postgres:x@db.${PROD}.supabase.co:5432/postgres`)).toEqual([PROD]);
    const mixed = `postgresql://postgres.${PROD}:x@db.${STAGE}.supabase.co:5432/postgres`;
    expect(checkStagingTarget({ allowedRef: STAGE, productionRefs: [PROD], dbUrl: mixed }).reasons).toContain("STAGING_DB_URL points at production");
    expect(checkStagingTarget({ allowedRef: STAGE, productionRefs: [PROD], dbUrl: "postgresql://postgres@localhost/postgres" }).ok).toBe(false);
    expect(checkStagingTarget({ allowedRef: STAGE, productionRefs: [PROD], dbUrl: `postgresql://postgres.${STAGE}:x@pooler.supabase.com/postgres` }).ok).toBe(true);
  });

  it("refuses production app hosts", () => {
    const r = checkStagingTarget({ allowedRef: STAGE, productionRefs: [PROD], supabaseUrl: url(STAGE), baseUrl: "https://liftrank-roan.vercel.app" });
    expect(r.reasons).toContain("E2E_BASE_URL is a production host");
    expect(checkStagingTarget({ allowedRef: STAGE, productionRefs: [PROD], supabaseUrl: url(STAGE), baseUrl: "https://x.example", productionHosts: ["x.example"] }).ok).toBe(false);
  });

  it("parses only real Supabase API URLs", () => {
    expect(refFromSupabaseUrl(url(STAGE))).toBe(STAGE);
    expect(refFromSupabaseUrl(`http://${STAGE}.supabase.co`)).toBeNull();
    expect(refFromSupabaseUrl(`https://${STAGE}.supabase.co.evil.example`)).toBeNull();
  });
});
