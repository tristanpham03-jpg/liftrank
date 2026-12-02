"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** A same-site path the app may open: "/x…", never "//host" or "/\host" (which browsers treat as another site). */
export function isInAppPath(path: unknown): path is string {
  return typeof path === "string" && path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\") && path.length <= 2000;
}

/**
 * iPhone app only: a link opened while SBLift is running (e.g. a tap on the workout Live Activity) switches pages
 * in place, like tapping a link, instead of the app reloading the whole site. The app sends a cancelable
 * `sblift:open` event with the path; handling it (preventDefault) tells the app not to load the page itself.
 * Browsers never send it.
 */
export function NativeOpenHandler() {
  const router = useRouter();
  useEffect(() => {
    const onOpen = (e: Event) => {
      const path = (e as CustomEvent<unknown>).detail;
      if (!isInAppPath(path)) return;
      e.preventDefault();
      router.push(path);
    };
    window.addEventListener("sblift:open", onOpen);
    return () => window.removeEventListener("sblift:open", onOpen);
  }, [router]);
  return null;
}
