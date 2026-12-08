"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { ACCENTS, ACCENT_KEY, DEFAULT_ACCENT, DEFAULT_LOOK, LOOKS, LOOK_KEY, applyAppearance, isAccent, isLook, type Accent, type Look } from "@/lib/looks";
import { syncStatusBar } from "@/components/appearance-sync";

/** Settings → Appearance: light or dark, and the accent colour the light look is built from. Saved on this device. */
export function LookPicker() {
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  const [accent, setAccent] = useState<Accent>(DEFAULT_ACCENT);
  useEffect(() => {
    const root = document.documentElement;
    const l = root.getAttribute("data-look");
    const a = root.getAttribute("data-accent");
    // Reads what the pre-paint script applied; nothing to subscribe to.
    /* eslint-disable react-hooks/set-state-in-effect */
    if (isLook(l)) setLook(l);
    if (isAccent(a)) setAccent(a);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  const apply = (l: Look, a: Accent) => {
    setLook(l);
    setAccent(a);
    try {
      localStorage.setItem(LOOK_KEY, l);
      localStorage.setItem(ACCENT_KEY, a);
    } catch {}
    document.documentElement.setAttribute("data-accent", a);
    applyAppearance(l, ACCENTS[a].hex);
    syncStatusBar(l);
  };
  return (
    <section className="glass mt-6 rounded-[var(--radius-panel)] p-5" aria-labelledby="look-heading">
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
            onClick={() => apply(k, accent)}
            className={cn("rounded-[14px] border px-3 py-2.5 text-left", look === k ? "border-fg/50 bg-white/[0.04]" : "border-white/10 hover:border-white/20")}
          >
            <span className="block font-medium">{LOOKS[k].label}</span>
            <span className="block text-[13px] text-fg-3">{LOOKS[k].note}</span>
          </button>
        ))}
      </div>
      <h3 className="mt-4 text-sm font-medium">Colour</h3>
      {look === "dark" ? <p className="text-[13px] text-fg-3">Colours apply to the light look.</p> : null}
      <div role="radiogroup" aria-label="Colour" className="mt-2 flex flex-wrap gap-2.5">
        {(Object.keys(ACCENTS) as Accent[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={accent === k}
            aria-label={ACCENTS[k].label}
            title={ACCENTS[k].label}
            onClick={() => apply(look, k)}
            className={cn("flex h-11 w-11 items-center justify-center rounded-full ring-offset-2 ring-offset-bg", accent === k && "ring-2 ring-fg")}
            style={{ background: ACCENTS[k].hex }}
          >
            {accent === k ? <Check size={18} aria-hidden className="text-white" /> : null}
          </button>
        ))}
      </div>
    </section>
  );
}
