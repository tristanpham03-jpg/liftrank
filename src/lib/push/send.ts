import "server-only";
import { sendNotification } from "web-push";
import { communityEnabled } from "@/lib/community/flag";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPushHost, pushPayload, type Claim } from "./payload";

/** VAPID keys identify this site to the push services. Without all of them, notifications don't exist in the app. */
function keys() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  // Who runs the sender: the site's own address. Never a person's email; Apple and Google receive it.
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  const subject = site?.startsWith("https://") ? site : "https://liftrank-roan.vercel.app"; // must be https, so not a local address
  return communityEnabled() && publicKey && privateKey ? { publicKey, privateKey, subject } : null;
}

/** For the browser, or null when notifications aren't set up here. */
export function pushKey(): string | null {
  return keys()?.publicKey ?? null;
}

// Someone with the chat open reads the message within one refresh (5 s); then there's nothing to notify about.
const GRACE_MS = 7_000;

/** Notifies the other person's devices about a message just sent. Runs after the answer; it never fails the send. */
export async function notifyMessage(messageId: string) {
  const vapidDetails = keys();
  if (!vapidDetails) return;
  try {
    await new Promise((r) => setTimeout(r, GRACE_MS));
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("claim_message_push", { p_message: messageId });
    if (error) throw new Error(error.message);
    const claim = data as Claim | null;
    if (!claim?.devices.length) return;
    const payload = JSON.stringify(pushPayload(claim));
    const gone: string[] = [];
    await Promise.all(
      claim.devices.filter((d) => isPushHost(d.endpoint)).map(async (d) => {
        try {
          // Topic: while a phone is off, only the newest message of a chat waits for it.
          await sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, payload, {
            vapidDetails, TTL: 24 * 60 * 60, urgency: "high", topic: claim.chat_id.replaceAll("-", ""), timeout: 8_000,
          });
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) gone.push(d.id);
          else console.warn("[push] not delivered", status ?? "no answer"); // never the address or the words
        }
      }),
    );
    if (gone.length) await admin.from("push_subscriptions").delete().in("id", gone);
  } catch (e) {
    console.warn("[push] failed", e instanceof Error ? e.message : "");
  }
}
