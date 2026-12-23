/** What the server's claim_message_push returns (docs/community-v1/push.sql). `body` is null for a request. */
export type Claim = {
  chat_id: string;
  username: string;
  name: string;
  body: string | null;
  devices: { id: string; endpoint: string; p256dh: string; auth: string }[];
};

/**
 * The push services browsers really use (Chrome and others, Safari, Firefox, Edge). A device's address comes from the
 * device, and the server posts to it, so anything else is refused here as well as by the database.
 */
export function isPushHost(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  const h = url.hostname;
  return h === "fcm.googleapis.com" || h === "push.services.mozilla.com" || [".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"].some((s) => h.endsWith(s));
}

const PREVIEW = 140;

/** What public/sw.js shows. Long messages are cut (whole characters, so an emoji is never halved). */
export function pushPayload(c: Claim) {
  const chars = [...(c.body ?? "").replace(/\s+/g, " ").trim()];
  return {
    title: c.name,
    body: c.body === null ? "Sent you a message request" : chars.length > PREVIEW ? `${chars.slice(0, PREVIEW - 1).join("").trimEnd()}…` : chars.join(""),
    url: `/community/messages/${encodeURIComponent(c.username)}`,
    tag: `chat-${c.chat_id}`,
  };
}
