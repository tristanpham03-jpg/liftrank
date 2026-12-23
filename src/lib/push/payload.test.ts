import { describe, expect, it } from "vitest";
import { activityPayload, isPushHost, pushPayload, type Claim } from "./payload";

const claim: Claim = { chat_id: "c1", username: "sam_1", name: "Sam", body: "hi", devices: [] };

describe("push", () => {
  it("only posts to real push services", () => {
    for (const ok of ["https://fcm.googleapis.com/fcm/send/a", "https://web.push.apple.com/a", "https://updates.push.services.mozilla.com/wpush/v2/a", "https://wns2-by3p.notify.windows.com/w/?token=a"]) expect(isPushHost(ok), ok).toBe(true);
    for (const bad of ["http://web.push.apple.com/a", "https://evil.com/fcm.googleapis.com", "https://web.push.apple.com.evil.com/a", "https://evilpush.apple.com/a", "https://fcm.googleapis.com@evil.com/a", "https://u@fcm.googleapis.com/a", "https://fcm.googleapis.com:8443/a", "https://localhost/a", "nope"]) expect(isPushHost(bad), bad).toBe(false);
  });
  it("shows the words of a chat, but never of a request", () => {
    expect(pushPayload(claim)).toEqual({ title: "Sam", body: "hi", url: "/community/messages/sam_1", tag: "chat-c1" });
    expect(pushPayload({ ...claim, body: null }).body).toBe("Sent you a message request");
  });
  it("says what someone did and opens it", () => {
    const a = { id: "n1", type: "post_comment" as const, post_id: "p1", username: "sam_1", name: "Sam", devices: [] };
    expect(activityPayload(a)).toEqual({ title: "Sam", body: "Commented on your post", url: "/community/p/p1", tag: "activity-n1" });
    expect(activityPayload({ ...a, type: "friend_request", post_id: null })).toMatchObject({ body: "Sent you a friend request", url: "/u/sam_1" });
  });
  it("cuts a long message without breaking an emoji", () => {
    const body = pushPayload({ ...claim, body: "💪".repeat(500) }).body;
    expect([...body]).toHaveLength(140);
    expect(body.endsWith("💪…")).toBe(true);
    expect(pushPayload({ ...claim, body: "a\n\n b" }).body).toBe("a b");
  });
});
