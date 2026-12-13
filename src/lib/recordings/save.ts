"use client";

import { isNativeApp, nativeCall } from "@/lib/native";
import type { SaveItem } from "./library";

/*
 * Saving videos to the camera roll.
 * - In the iPhone app: the app downloads each one and adds it to Photos (it asks for "add only" access).
 * - On a phone's browser: the files are fetched, then the share sheet offers "Save N Videos". Sharing
 *   needs a fresh tap, so it's two steps: fetch (with progress), then a "Save" button that shares.
 * - On a computer: each one downloads (the links are marked as downloads), no fetch needed.
 */

export type SaveMode = "app" | "share" | "download";

export function saveMode(): SaveMode {
  if (isNativeApp()) return "app";
  if (typeof navigator !== "undefined" && typeof navigator.canShare === "function" && window.matchMedia?.("(pointer: coarse)").matches) {
    try {
      if (navigator.canShare({ files: [new File([""], "check.mp4", { type: "video/mp4" })] })) return "share";
    } catch {
      /* not supported */
    }
  }
  return "download";
}

export type AppSaveResult = { ok: true; saved: number } | { ok: false; reason: "denied" | "outdated" | "failed" };

/** Inside the iPhone app: downloads the videos and adds them to Photos. */
export async function saveInApp(items: SaveItem[]): Promise<AppSaveResult> {
  const call = nativeCall("SBLiftNative", "saveVideos", { items: items.map((i) => ({ url: i.url, fileName: i.fileName })) });
  if (!call) return { ok: false, reason: "failed" };
  try {
    const res = (await call) as { saved?: number } | undefined;
    return { ok: true, saved: Number(res?.saved ?? items.length) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const code = (e as { code?: string })?.code ?? "";
    if (code === "UNIMPLEMENTED" || /not implemented|unimplemented/i.test(msg)) return { ok: false, reason: "outdated" };
    if (/denied|not allowed|authori/i.test(msg)) return { ok: false, reason: "denied" };
    return { ok: false, reason: "failed" };
  }
}

/** Fetches the videos for the share sheet, one at a time, reporting progress. */
export async function fetchForShare(items: SaveItem[], onProgress: (done: number) => void): Promise<File[]> {
  const files: File[] = [];
  for (const item of items) {
    const res = await fetch(item.url);
    if (!res.ok) throw new Error(`fetch ${res.status}`);
    const blob = await res.blob();
    files.push(new File([blob], item.fileName, { type: item.mime }));
    onProgress(files.length);
  }
  return files;
}

/** The share sheet with the fetched files. Call it straight from a tap. */
export async function shareFiles(files: File[]): Promise<"shared" | "cancelled" | "failed"> {
  try {
    await navigator.share({ files });
    return "shared";
  } catch (e) {
    return e instanceof DOMException && e.name === "AbortError" ? "cancelled" : "failed";
  }
}

/** On a computer: each link downloads (it's marked as an attachment). A short gap so the browser takes each one. */
export async function downloadAll(items: SaveItem[]) {
  for (const [i, item] of items.entries()) {
    if (i) await new Promise((r) => setTimeout(r, 400));
    const a = document.createElement("a");
    a.href = item.url;
    a.download = item.fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}
