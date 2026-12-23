"use client";

import { removePush, savePush } from "@/app/(app)/community/push-actions";
import { isAppUserAgent } from "@/lib/auth-links";

/**
 * This device's notifications.
 *   app: the installed iPhone app, which can't receive them. install: an iPhone browser, where only a Home Screen
 *   app can. blocked: refused in the phone's or browser's settings; asking again does nothing.
 */
export type PushState = "on" | "off" | "blocked" | "install" | "app" | "unsupported";

// Who turned it on here. After switching accounts, the next person decides for themselves.
const OWNER = "sblift:push-owner";
const owner = () => {
  try {
    return localStorage.getItem(OWNER);
  } catch {
    return null;
  }
};
const setOwner = (id: string | null) => {
  try {
    if (id) localStorage.setItem(OWNER, id);
    else localStorage.removeItem(OWNER);
  } catch {}
};

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

async function current() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function pushState(userId: string): Promise<PushState> {
  if (isAppUserAgent(navigator.userAgent)) return "app";
  if (isIOS() && !isInstalled()) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && owner() === userId && (await current()) ? "on" : "off";
}

function bytes(key: string) {
  const s = atob(key.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(key.length / 4) * 4, "="));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function subscribe(key: string) {
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const reg = await navigator.serviceWorker.ready;
  await (await reg.pushManager.getSubscription())?.unsubscribe(); // another account's, or made with an older key
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
}

/** Only from a tap: phones refuse to ask otherwise, so permission comes before anything slow. */
export async function turnOnPush(userId: string, key: string): Promise<{ state: PushState; error?: string }> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { state: permission === "denied" ? "blocked" : "off" };
  const failed = { state: "off" as const, error: "Couldn’t turn on notifications. Try again." };
  try {
    // Can take a few seconds the first time. With no way to reach the browser's push service it never settles.
    const sub = await Promise.race([subscribe(key), new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 30_000))]);
    const res = await savePush(sub.toJSON());
    if (!res.ok) {
      await sub.unsubscribe();
      return failed;
    }
    setOwner(userId);
    return { state: "on" };
  } catch {
    return failed;
  }
}

export async function turnOffPush(): Promise<{ state: PushState; error?: string }> {
  try {
    const sub = await current();
    // Off on the device first: from here nothing can arrive, even if the server can't be reached.
    await sub?.unsubscribe();
    setOwner(null);
    if (sub) await removePush(sub.endpoint).catch(() => {});
    return { state: "off" };
  } catch {
    return { state: "on", error: "Couldn’t turn off notifications. Try again." };
  }
}

/** On opening the app: the address can change, and signing out forgets it. Only for whoever turned it on here. */
export async function keepPush(userId: string) {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || owner() !== userId) return;
  const sub = await current();
  if (sub) await savePush(sub.toJSON());
}
