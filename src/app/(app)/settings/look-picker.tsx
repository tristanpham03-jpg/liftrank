"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { DEFAULT_LOOK, LOOKS, LOOK_BG, LOOK_KEY, isLook, type Look } from "@/lib/looks";

const SWATCH: Record<Look, [string, string, string]> = {
  glass: ["#0F131D", "#b5a0ff", "#f3f4f8"],
  ink: ["#0C0E12", "#13161c", "#9db4ff"],
  logbook: ["#F3F1EC", "#17181c", "#1f49d8"],
  athletic: ["#141517", "#1c1d20", "#ff5a1f"],
};

/** Try a look on this device (saved in this browser only; lib/looks.ts sets everyone's default). */
export function LookPicker() {
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  useEffect(() => {
    const v = document.documentElement.getAttribute("data-look");
    // Reads the look the pre-paint script applied; nothing to subscribe to.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isLook(v)) setLook(v);
  }, []);
  const choose = (v: Look) => {
    setLook(v);
    try {
      localStorage.setItem(LOOK_KEY, v);
    } catch {}
    document.documentElement.setAttribute("data-look", v);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", LOOK_BG[v]);
  };
  return (
    <section className="glass mt-6 rounded-[var(--radius-panel)] p-5" aria-labelledby="look-heading">
      <h2 id="look-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
        Look <span className="text-[13px] font-normal text-fg-3">(preview)</span>
      </h2>
      <p className="mt-1 text-sm text-fg-3">Try a different look for the app. Only this device changes.</p>
      <div role="radiogroup" aria-label="Look" className="mt-3 grid gap-2">
        {(Object.keys(LOOKS) as Look[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={look === k}
            onClick={() => choose(k)}
            className={cn("flex items-center gap-3 rounded-[14px] border px-3 py-2.5 text-left", look === k ? "border-fg/40" : "border-white/10 hover:border-white/20")}
          >
            <span aria-hidden className="flex h-9 w-9 shrink-0 overflow-hidden rounded-[10px] border border-white/10">
              {SWATCH[k].map((c) => (
                <span key={c} className="flex-1" style={{ background: c }} />
              ))}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{LOOKS[k].label}</span>
              <span className="block text-[13px] text-fg-3">{LOOKS[k].note}</span>
            </span>
            {look === k ? <Check size={18} aria-hidden className="shrink-0" /> : null}
          </button>
        ))}
      </div>
    </section>
  );
}
