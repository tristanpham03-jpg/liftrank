import { describe, expect, it } from "vitest";
import { fitWithin, frameRatio } from "./photo";
import { defaultAudience, postError } from "./rules";

describe("post photos", () => {
  it("shrinks to 1,600 px on the long side, keeps the shape, never enlarges", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(9000, 2)).toEqual({ width: 1600, height: 1 });
  });
  it("holds feed frames between 4:5 and 1.91:1", () => {
    expect(frameRatio(1080, 1920)).toBe(0.8);
    expect(frameRatio(1000, 1000)).toBe(1);
    expect(frameRatio(3000, 1000)).toBe(1.91);
  });
  it("a photo can stand without words; four at most; photos default to Friends", () => {
    expect(postError("", null, "friends", false, 1)).toBeNull();
    expect(postError("", null, "friends", false, 0)).toBe("post_empty");
    expect(postError("hi", null, "friends", false, 5)).toBe("too_many_photos");
    expect(postError("", "physique", "community", false, 1)).toBe("confirm_audience");
    expect(defaultAudience("media")).toBe("friends");
  });
});
