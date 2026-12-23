import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { sessionIsDead } from "./ended-session";

describe("sessionIsDead", () => {
  it("is true for a deleted account or a session Auth no longer has", () => {
    expect(sessionIsDead(new AuthApiError("User from sub claim in JWT does not exist", 403, "user_not_found"))).toBe(true);
    expect(sessionIsDead(new AuthSessionMissingError())).toBe(true);
  });

  it("is false for temporary or unclear failures, so nobody is signed out by them", () => {
    for (const e of [
      null,
      new AuthRetryableFetchError("fetch failed", 0),
      new AuthRetryableFetchError("Service unavailable", 503),
      new AuthApiError("Database error", 500, "unexpected_failure"),
      new AuthApiError("Too many requests", 429, "over_request_rate_limit"),
      new AuthApiError("Forbidden", 403, undefined),
      new Error("user_not_found"),
    ]) {
      expect(sessionIsDead(e)).toBe(false);
    }
  });
});
