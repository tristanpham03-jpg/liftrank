"use client";

import { useEffect } from "react";
import { nativeCall } from "@/lib/native";

/** iPhone app: dark status-bar text over the light look, light text over the dark one. */
export function syncStatusBar(look: string) {
  void nativeCall("StatusBar", "setStyle", { style: look === "light" ? "LIGHT" : "DARK" })?.catch(() => {});
}

/** Once per page load: matches the native status bar to the look the pre-paint script applied. */
export function AppearanceSync() {
  useEffect(() => {
    syncStatusBar(document.documentElement.getAttribute("data-look") ?? "dark");
  }, []);
  return null;
}
