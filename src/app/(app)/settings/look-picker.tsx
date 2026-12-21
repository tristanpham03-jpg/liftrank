"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { DEFAULT_LOOK, LOOKS, LOOK_KEY, applyAppearance, isLook, type Look } from "@/lib/looks";
import { syncStatusBar } from "@/components/appearance-sync";

/** Settings → Appearance: light or dark. Saved on this device. */
export function LookPicker() {
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  useEffect(() => {
    const l = document.documentElement.getAttribute("data-look");
    // Reads what the pre-paint script applied; nothing to subscribe to.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isLook(l)) setLook(l);
  }, []);
  const apply = (l: Look) => {
    setLook(l);
    try {
      localStorage.setItem(LOOK_KEY, l);
    } catch {}
    applyAppearance(l);
    syncStatusBar(l);
  };
  return (
    <section className="flush glass mt-6 rounded-[var(--radius-panel)] p-5 flat:px-4" aria-labelledby="look-heading">
      <h2 id="look-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
        Appearance
      </h2>
      <p className="mt-1 text-sm text-fg-3">Saved on this device.</p>
      <div role="radiogroup" aria-label="Look" className="mt-3 grid grid-cols-2 gap-2">
        {(Object.keys(LOOKS) as Look[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={look === k}
            onClick={() => apply(k)}
            className={cn("rounded-[14px] border px-3 py-2.5 text-left", look === k ? "border-fg/50 bg-white/[0.04]" : "border-white/10 hover:border-white/20")}
          >
            <span className="block font-medium">{LOOKS[k].label}</span>
            <span className="block text-[13px] text-fg-3">{LOOKS[k].note}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
