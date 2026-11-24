"use client";

import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { hapticError, hapticSuccess, hapticTap, isNativeApp, nativeShare, nativeShareFile } from "@/lib/native";

const noSubscribe = () => () => {};

/** A tiny PNG made on the spot, so the image share needs no server. */
async function samplePng(): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 600;
  canvas.height = 315;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0F131D";
  ctx.fillRect(0, 0, 600, 315);
  ctx.fillStyle = "#f3f4f8";
  ctx.font = "bold 48px -apple-system, sans-serif";
  ctx.fillText("SBLift share test", 40, 175);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no blob"))), "image/png"));
}

export function NativeChecks() {
  const [log, setLog] = useState<string[]>([]);
  const note = (line: string) => setLog((l) => [line, ...l].slice(0, 8));
  // null on the server (it can't know); the real answer after hydration, so the first render matches.
  const inApp = useSyncExternalStore(noSubscribe, isNativeApp, () => null);
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-2" data-testid="native-state">
        {inApp === null ? "…" : inApp ? "Running in the SBLift app" : "Running in a browser (buttons do nothing)"}
      </p>
      <Button block variant="secondary" onClick={() => (hapticTap(), note("haptic: tap"))}>Haptic: tap</Button>
      <Button block variant="secondary" onClick={() => (hapticSuccess(), note("haptic: success"))}>Haptic: success</Button>
      <Button block variant="secondary" onClick={() => (hapticError(), note("haptic: error"))}>Haptic: error</Button>
      <Button
        block
        variant="secondary"
        onClick={async () => note(`share link: ${await nativeShare({ title: "SBLift", text: "Share test", url: location.origin })}`)}
      >
        Share a link
      </Button>
      <Button
        block
        variant="secondary"
        onClick={async () => note(`share image: ${await nativeShareFile(await samplePng(), "sblift-share-test.png")}`)}
      >
        Share an image
      </Button>
      <ul className="space-y-1 text-sm text-fg-2" aria-live="polite">
        {log.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
