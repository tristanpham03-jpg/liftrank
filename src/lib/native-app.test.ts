import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/.well-known/apple-app-site-association/route";
import { hapticSuccess, isNativeApp } from "./native";

describe("apple-app-site-association", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is a 404 until APPLE_TEAM_ID is set", async () => {
    vi.stubEnv("APPLE_TEAM_ID", "");
    expect(GET().status).toBe(404);
  });

  it("rejects a malformed team id", () => {
    vi.stubEnv("APPLE_TEAM_ID", "abc");
    expect(GET().status).toBe(404);
  });

  it("lists only the app's link paths for the app id", async () => {
    vi.stubEnv("APPLE_TEAM_ID", "ABCDE12345");
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = await res.json();
    expect(body.applinks.details[0].appIDs).toEqual(["ABCDE12345.app.sblift.ios"]);
    const paths = body.applinks.details[0].components.map((c: { "/": string }) => c["/"]);
    expect(paths).toContain("/auth/confirm");
    expect(paths).toContain("/invite/*");
    expect(paths).not.toContain("*");
    expect(paths.some((p: string) => p.startsWith("/api") || p.startsWith("/settings"))).toBe(false);
  });
});

describe("native bridge helpers", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("do nothing in a browser", () => {
    expect(isNativeApp()).toBe(false);
    expect(() => hapticSuccess()).not.toThrow();
  });

  it("call the shell's Haptics plugin inside the app and swallow failures", async () => {
    const nativePromise = vi.fn().mockRejectedValue(new Error("not implemented"));
    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true, nativePromise } });
    expect(isNativeApp()).toBe(true);
    hapticSuccess();
    expect(nativePromise).toHaveBeenCalledWith("Haptics", "notification", { type: "SUCCESS" });
    await Promise.resolve();
  });
});
