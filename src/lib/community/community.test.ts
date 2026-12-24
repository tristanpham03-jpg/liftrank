import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "./cursor";
import { FIXTURE_ME, FixtureCommunity } from "./fixtures";
import { communityEnabled, communityFixtures } from "./flag";
import { canViewPost, defaultAudience, needsBroadConfirm, postError, threadComments, type Relation } from "./rules";
import type { Audience, Comment } from "./types";

const base: Relation = { isAuthor: false, signedIn: true, removed: false, blocked: false, friends: false, activeFollow: false };
const me = { id: FIXTURE_ME, username: "tester", display_name: "Tester", avatar_path: null };

describe("post visibility (mirrors public._can_view_post and the SQL test matrix)", () => {
  const matrix: [string, Partial<Relation>, Record<Audience, boolean>][] = [
    ["author", { isAuthor: true }, { community: true, followers: true, friends: true }],
    ["friend", { friends: true }, { community: true, followers: true, friends: true }],
    ["active follower", { activeFollow: true }, { community: true, followers: true, friends: false }],
    ["anyone signed in", {}, { community: true, followers: false, friends: false }],
    ["blocked either way", { blocked: true, friends: true, activeFollow: true }, { community: false, followers: false, friends: false }],
    ["signed out", { signedIn: false }, { community: false, followers: false, friends: false }],
    ["removed (not the author)", { removed: true, friends: true }, { community: false, followers: false, friends: false }],
    ["removed, author", { removed: true, isAuthor: true }, { community: true, followers: true, friends: true }],
  ];
  for (const [who, rel, expected] of matrix) {
    it(who, () => {
      for (const a of ["community", "followers", "friends"] as Audience[]) {
        expect(canViewPost(a, { ...base, ...rel }), `${who} / ${a}`).toBe(expected[a]);
      }
    });
  }
});

describe("composer rules", () => {
  it("defaults text to Community and media to Friends", () => {
    expect(defaultAudience("text")).toBe("community");
    expect(defaultAudience("media")).toBe("friends");
  });
  it("asks for confirmation only for physique beyond Friends", () => {
    expect(needsBroadConfirm("physique", "friends")).toBe(false);
    expect(needsBroadConfirm("physique", "followers")).toBe(true);
    expect(needsBroadConfirm("physique", "community")).toBe(true);
    expect(needsBroadConfirm("form_check", "community")).toBe(false);
    expect(postError("hi", "physique", "community", false)).toBe("confirm_audience");
    expect(postError("hi", "physique", "community", true)).toBeNull();
  });
  it("validates like create_post", () => {
    expect(postError("   ", null, "community", false)).toBe("post_empty");
    expect(postError("x".repeat(2001), null, "community", false)).toBe("post_too_long");
    expect(postError("x".repeat(2000), null, "community", false)).toBeNull();
  });
});

describe("comment threads", () => {
  const c = (id: string, parent: string | null, deleted = false): Comment => ({
    id, parent_id: parent, body: deleted ? null : id, deleted, helpful: false, created_at: "2026-12-19T00:00:00Z", mine: false, author: null,
  });
  it("nests replies and hides placeholders without replies", () => {
    const t = threadComments([c("a", null), c("b", "a"), c("gone", null, true), c("kept", null, true), c("r", "kept")]);
    expect(t.map((x) => [x.comment.id, x.replies.map((r) => r.id)])).toEqual([["a", ["b"]], ["kept", ["r"]]]);
  });
});

describe("feed cursor", () => {
  it("round-trips and rejects junk", () => {
    const cur = { at: "2026-12-19T10:00:00.123Z", id: "00000000-0000-4000-8000-00000000a001" };
    expect(decodeCursor(encodeCursor(cur))).toEqual(cur);
    expect(decodeCursor("not-a-cursor")).toBeNull();
    expect(decodeCursor(Buffer.from("2026-12-19|x").toString("base64url"))).toBeNull();
    expect(decodeCursor(null)).toBeNull();
  });
});

describe("Community flag", () => {
  it("is off unless COMMUNITY_ENABLED=1", () => {
    expect(communityEnabled({})).toBe(false);
    expect(communityEnabled({ COMMUNITY_ENABLED: "true" })).toBe(false);
    expect(communityEnabled({ COMMUNITY_ENABLED: "1" })).toBe(true);
  });
  it("never uses fixtures on a production deployment", () => {
    expect(communityFixtures({ COMMUNITY_ENABLED: "1", COMMUNITY_FIXTURES: "1" })).toBe(true);
    expect(communityFixtures({ COMMUNITY_ENABLED: "1", COMMUNITY_FIXTURES: "1", VERCEL_ENV: "production" })).toBe(false);
    expect(communityFixtures({ COMMUNITY_FIXTURES: "1" })).toBe(false);
  });
});

describe("development fixtures follow the same rules", () => {
  const titles = (s: FixtureCommunity, kind: "community" | "following") => s.feed(kind, null, me, 50).items.map((p) => p.author.username + ":" + p.audience);

  it("community feed: Community posts only, never from a blocked person", () => {
    const s = new FixtureCommunity(Date.parse("2026-12-19T12:00:00Z"));
    const t = titles(s, "community");
    expect(t).toEqual(expect.arrayContaining(["fixture_maya:community", "fixture_lee:community"]));
    expect(t.some((x) => x.startsWith("fixture_kai"))).toBe(false);
    expect(t.some((x) => !x.endsWith(":community"))).toBe(false);
  });

  it("following feed: active follows and friends; dormant follows and non-followed people excluded", () => {
    const s = new FixtureCommunity();
    const t = titles(s, "following");
    expect(t).toContain("fixture_maya:followers");
    expect(t).toContain("fixture_jon:friends");
    expect(t).not.toContain("fixture_rio:followers"); // dormant: Rio's profile isn't public
    expect(t.some((x) => x.startsWith("fixture_lee"))).toBe(false);
  });

  it("hides blocked people's comments and keeps placeholders only under replies", () => {
    const s = new FixtureCommunity();
    const post = s.post("00000000-0000-4000-8000-00000000a001", me)!;
    expect(post.comments.some((c) => c.body?.includes("Blocked"))).toBe(false);
    expect(post.comment_count).toBe(2);
  });

  it("posting: idempotent publish, physique confirmation, comments and deletion", () => {
    const s = new FixtureCommunity();
    const clientId = "00000000-0000-4000-8000-0000000b0001";
    const input = { clientId, body: "Leg day", category: null, audience: "community" as const, commentsEnabled: true, confirmBroad: false, photos: [] };
    const id = s.createPost(input);
    expect(s.createPost({ ...input, body: "retry" })).toBe(id);
    expect(() => s.createPost({ ...input, clientId: "00000000-0000-4000-8000-0000000b0002", category: "physique" })).toThrow("confirm_audience");
    const c = s.addComment(id, "first", null);
    const r = s.addComment(id, "reply", c);
    expect(() => s.addComment(id, "nested", r)).toThrow("not_found");
    s.deleteComment(c);
    expect(s.post(id, me)!.comments.find((x) => x.id === c)).toMatchObject({ deleted: true, body: null, author: null });
    s.deletePost(id);
    expect(s.post(id, me)).toBeNull();
  });

  it("can't see, comment on or report what the rules hide", () => {
    const s = new FixtureCommunity();
    const hidden = "00000000-0000-4000-8000-00000000a005"; // Lee's followers-only post
    expect(s.post(hidden, me)).toBeNull();
    expect(() => s.addComment(hidden, "hi", null)).toThrow("not_found");
    expect(() => s.report("post", hidden, "spam")).toThrow("not_found");
    s.report("post", "00000000-0000-4000-8000-00000000a004", "spam");
    expect(() => s.report("post", "00000000-0000-4000-8000-00000000a004", "spam")).toThrow("already_reported");
    expect(() => s.follow("fixture_rio")).toThrow("not_found"); // not public: no new follows
  });
});

describe("newLook", () => {
  it("comes with Community, or on its own with NEW_LOOK=1, and is off otherwise", async () => {
    const { newLook } = await import("./flag");
    expect(newLook({})).toBe(false);
    expect(newLook({ NEW_LOOK: "1" })).toBe(true);
    expect(newLook({ COMMUNITY_ENABLED: "1" })).toBe(true);
  });
});

describe("likes", () => {
  it("counts everyone but blocked people, and twice is once", () => {
    const c = new FixtureCommunity();
    const post = () => c.feed("community", null, me).items.find((p) => p.author.username === "fixture_maya")!;
    expect(post()).toMatchObject({ like_count: 1, liked: false });
    c.setLike(post().id, true);
    c.setLike(post().id, true);
    expect(post()).toMatchObject({ like_count: 2, liked: true });
    c.setLike(post().id, false);
    expect(post()).toMatchObject({ like_count: 1, liked: false });
    const hidden = c.posts.find((p) => p.body!.startsWith("Blocked"))!;
    expect(() => c.setLike(hidden.id, true)).toThrow("not_found");
  });
});
