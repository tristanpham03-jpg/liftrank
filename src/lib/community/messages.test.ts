import { describe, expect, it } from "vitest";
import { MESSAGES_PAGE, mergeNewest, mergeOlder, startsNewStretch, type Message } from "./messages";

const m = (n: number, body: string | null = `m${n}`): Message => ({ id: String(n), body, mine: false, client_id: null, created_at: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString() });
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => m(a + i));

describe("messages", () => {
  it("a short page is the whole chat, so a deleted chat empties", () => {
    expect(mergeNewest(range(1, 9), range(8, 9))).toEqual(range(8, 9));
    expect(mergeNewest(range(1, 9), [])).toEqual([]);
  });
  it("keeps older pages already loaded, once each, with the newest page's words", () => {
    const newest = range(20, 19 + MESSAGES_PAGE);
    newest[3] = m(23, null);
    const merged = mergeNewest(range(1, 40), newest);
    expect(merged.map((x) => Number(x.id))).toEqual(range(1, 19 + MESSAGES_PAGE).map((x) => Number(x.id)));
    expect(merged.find((x) => x.id === "23")!.body).toBeNull();
  });
  it("adds an older page without repeats", () => {
    expect(mergeOlder(range(5, 9), range(1, 5)).map((x) => x.id)).toEqual(range(1, 9).map((x) => x.id));
  });
  it("time headings", () => {
    expect(startsNewStretch(undefined, m(1).created_at)).toBe(true);
    expect(startsNewStretch(m(1).created_at, m(50).created_at)).toBe(false);
    expect(startsNewStretch(m(1).created_at, m(70).created_at)).toBe(true);
  });
});
