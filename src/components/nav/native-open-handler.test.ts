import { describe, expect, it } from "vitest";
import { isInAppPath } from "./native-open-handler";

describe("isInAppPath", () => {
  it("accepts site paths", () => {
    expect(isInAppPath("/training")).toBe(true);
    expect(isInAppPath("/training/sessions?x=1")).toBe(true);
  });
  it("rejects other sites and non-strings", () => {
    for (const p of ["//evil.example", "/\\evil.example", "https://evil.example", "training", "", null, 3, "/" + "a".repeat(2001)]) {
      expect(isInAppPath(p)).toBe(false);
    }
  });
});
