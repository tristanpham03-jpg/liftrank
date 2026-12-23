import "server-only";
import { sendNotification } from "web-push";
import { communityEnabled } from "@/lib/community/flag";
import { createAdminClient } from "@/lib/supabase/admin";
import { activityPayload, isPushHost, pushPayload, type Activity, type Claim, type Device } from "./payload";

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
// It also leaves a moment to take back a mistaken follow, request or comment.
const GRACE_MS = 7_000;

type Vapid = NonNullable<ReturnType<typeof keys>>;

/** One notification to each of a person's devices. Forgets the ones that no longer exist. */
async function deliver(admin: ReturnType<typeof createAdminClient>, vapidDetails: Vapid, devices: Device[], payload: object, topicId: string) {
  const gone: string[] = [];
  await Promise.all(
    devices.filter((d) => isPushHost(d.endpoint)).map(async (d) => {
      try {
        // Topic: while a phone is off, only the newest with the same one waits for it (so one per chat).
        await sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(payload), {
          vapidDetails, TTL: 24 * 60 * 60, urgency: "high", topic: topicId.replaceAll("-", ""), timeout: 8_000,
        });
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(d.id);
        else console.warn("[push] not delivered", status ?? "no answer"); // never the address or the words
      }
    }),
  );
  if (gone.length) await admin.from("push_subscriptions").delete().in("id", gone);
}

/** Runs after the answer to whatever caused it, and never fails it. */
async function later(fn: (admin: ReturnType<typeof createAdminClient>, vapid: Vapid) => Promise<unknown>) {
  const vapid = keys();
  if (!vapid) return;
  try {
    await new Promise((r) => setTimeout(r, GRACE_MS));
    await fn(createAdminClient(), vapid);
  } catch (e) {
    console.warn("[push] failed", e instanceof Error ? e.message : "");
  }
}

/** Notifies the other person's devices about a message just sent. */
export async function notifyMessage(messageId: string) {
  await later(async (admin, vapid) => {
    const { data, error } = await admin.rpc("claim_message_push", { p_message: messageId });
    if (error) throw new Error(error.message);
    const claim = data as Claim | null;
    if (claim) await deliver(admin, vapid, claim.devices, pushPayload(claim), claim.chat_id);
  });
}

/**
 * Notifies whoever should hear about what this person just did: a friend request or its answer, a follow, a comment or
 * reply. `actorId` is the signed-in person, never anything the browser sent; the database works out the rest.
 */
export async function notifyActivity(actorId: string) {
  await later(async (admin, vapid) => {
    const { data, error } = await admin.rpc("claim_activity_push", { p_actor: actorId });
    if (error) throw new Error(error.message);
    await Promise.all((data as Activity[]).map((a) => deliver(admin, vapid, a.devices, activityPayload(a), a.id)));
  });
}
