import { describe, expect, it } from "vitest";
import { classifyLinkFailure, isAppUserAgent, linkFailurePath } from "./auth-links";

describe("emailed auth links that fail", () => {
  it("classifies Supabase's expired code and the missing PKCE verifier", () => {
    expect(classifyLinkFailure("otp_expired")).toBe("expired");
    expect(classifyLinkFailure("pkce_code_verifier_not_found")).toBe("other-browser");
    expect(classifyLinkFailure("bad_code_verifier")).toBe("failed");
    expect(classifyLinkFailure("access_denied")).toBe("failed");
    expect(classifyLinkFailure(null)).toBe("failed");
  });

  it("sends sign-up links to sign-in and reset links to a new reset request", () => {
    expect(linkFailurePath("expired", "/onboarding")).toBe("/login?error=expired");
    expect(linkFailurePath("other-browser", "/onboarding")).toBe("/login?error=confirmed");
    expect(linkFailurePath("failed", "/progress")).toBe("/login?error=link");
    expect(linkFailurePath("expired", "/reset-password")).toBe("/forgot-password?error=expired");
    expect(linkFailurePath("other-browser", "/reset-password")).toBe("/forgot-password?error=browser");
    expect(linkFailurePath("failed", "/reset-password")).toBe("/forgot-password?error=link");
  });

  it("recognises the iPhone app's user agent only", () => {
    expect(isAppUserAgent("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 SBLiftApp/0.1")).toBe(true);
    expect(isAppUserAgent("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1")).toBe(false);
    expect(isAppUserAgent(null)).toBe(false);
  });
});
