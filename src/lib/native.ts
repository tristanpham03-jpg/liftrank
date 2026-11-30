/**
 * Native touches when SBLift runs inside the iPhone app (a Capacitor shell that loads this site).
 * Capacitor injects `window.Capacitor` into the app's web view; in every browser it is absent and these
 * calls do nothing. No plugin package is bundled: the shell's plugins are called through its bridge.
 */

type Bridge = {
  isNativePlatform?: () => boolean;
  nativePromise?: (plugin: string, method: string, options?: Record<string, unknown>) => Promise<unknown>;
};

function bridge(): Bridge | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: Bridge }).Capacitor;
  return cap?.isNativePlatform?.() && typeof cap.nativePromise === "function" ? cap : null;
}

/** True inside the SBLift iPhone app. */
export function isNativeApp(): boolean {
  return bridge() !== null;
}

/** Calls a plugin of the app; null in a browser. Callers handle a rejected promise themselves. */
export function nativeCall(plugin: string, method: string, options?: Record<string, unknown>): Promise<unknown> | null {
  const cap = bridge();
  return cap ? cap.nativePromise!(plugin, method, options) : null;
}

function call(plugin: string, method: string, options?: Record<string, unknown>) {
  const cap = bridge();
  if (!cap) return;
  // Haptics are a nicety: a missing plugin or an older app build must never break the page.
  void cap.nativePromise!(plugin, method, options).catch(() => {});
}

/** A light tap (adding a set). */
export function hapticTap() {
  call("Haptics", "impact", { style: "LIGHT" });
}

/** Something finished well (workout saved, video uploaded). */
export function hapticSuccess() {
  call("Haptics", "notification", { type: "SUCCESS" });
}

/** Something failed and needs attention. */
export function hapticError() {
  call("Haptics", "notification", { type: "ERROR" });
}

export type NativeShareResult = "shared" | "cancelled" | "failed";

function cancelled(e: unknown) {
  return /cancel/i.test(e instanceof Error ? e.message : String(e));
}

/**
 * The iOS share sheet for a link, inside the app. Returns null in a browser (use the Web Share API there).
 * WKWebView's own navigator.share isn't reliable, so the app's Share plugin is used instead.
 */
export async function nativeShare(data: { title?: string; text?: string; url: string }): Promise<NativeShareResult | null> {
  const cap = bridge();
  if (!cap) return null;
  try {
    await cap.nativePromise!("Share", "share", { title: data.title, text: data.text, url: data.url, dialogTitle: data.title });
    return "shared";
  } catch (e) {
    return cancelled(e) ? "cancelled" : "failed";
  }
}

/** The iOS share sheet for a file the page made (a PR card), inside the app. Null in a browser. */
export async function nativeShareFile(file: Blob, fileName: string): Promise<NativeShareResult | null> {
  const cap = bridge();
  if (!cap) return null;
  try {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const res = (await cap.nativePromise!("SBLiftNative", "shareFile", { data, fileName })) as { completed?: boolean } | undefined;
    return res?.completed === false ? "cancelled" : "shared";
  } catch (e) {
    return cancelled(e) ? "cancelled" : "failed";
  }
}
