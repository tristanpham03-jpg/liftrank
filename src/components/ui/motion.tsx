"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/cn";

/*
 * Small motion primitives used across the app. Each one confirms or explains a change;
 * none is decoration. All respect reduced motion (see globals.css and `reduced()` below).
 */

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Two icons in one place; the one shown blurs in as the other blurs out (Copy → Check, Play → Selected).
 * Both stay mounted so the swap can animate both ways.
 */
export function SwapIcon({ on, off, onIcon, className }: { on: boolean; off: React.ReactNode; onIcon: React.ReactNode; className?: string }) {
  return (
    <span className={`swap-icon${className ? ` ${className}` : ""}`} aria-hidden>
      <span data-on={!on} className="inline-flex">
        {off}
      </span>
      <span data-on={on} className="inline-flex">
        {onIcon}
      </span>
    </span>
  );
}

const PULSE: Keyframe[] = [
  { transform: "scale(1)", boxShadow: "0 0 0 0 color-mix(in srgb, var(--color-success) 55%, transparent)" },
  { transform: "scale(1.045)", boxShadow: "0 0 0 6px color-mix(in srgb, var(--color-success) 22%, transparent)", offset: 0.35 },
  { transform: "scale(1)", boxShadow: "0 0 0 12px color-mix(in srgb, var(--color-success) 0%, transparent)" },
];
const PULSE_REDUCED: Keyframe[] = [
  { boxShadow: "0 0 0 2px color-mix(in srgb, var(--color-success) 60%, transparent)" },
  { boxShadow: "0 0 0 2px color-mix(in srgb, var(--color-success) 0%, transparent)" },
];
const SHAKE: Keyframe[] = [{ transform: "translateX(0)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(-2px)" }, { transform: "translateX(0)" }];

/**
 * Pulse to confirm: `const [ref, pulse] = usePulse<HTMLButtonElement>()`, then `pulse()` when the save
 * lands (a green ring swells and fades; the control grows a touch and settles). `pulse("error")` gives
 * a short shake instead. Restartable: a second save pulses again.
 */
export function usePulse<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const pulse = useCallback((kind: "ok" | "error" = "ok") => {
    const el = ref.current;
    if (!el?.animate) return;
    if (kind === "error") {
      if (!reduced()) el.animate(SHAKE, { duration: 280, easing: "ease-out" });
      return;
    }
    el.animate(reduced() ? PULSE_REDUCED : PULSE, { duration: reduced() ? 500 : 520, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
  }, []);
  return [ref, pulse] as const;
}

/** The one view-transition name an in-page expand uses (only one runs at a time). */
export const MORPH = "expand";

type VT = { finished: Promise<void> };
const startVT = (fn: () => void): VT | null => {
  const d = document as Document & { startViewTransition?: (cb: () => void) => VT };
  if (reduced() || typeof d.startViewTransition !== "function") return null;
  return d.startViewTransition(fn);
};

/**
 * Expand the same element: the thing you tapped grows into what it opens (a tile into its player),
 * rather than a new box appearing. The opened element must carry `style={{ viewTransitionName: MORPH }}`.
 * Without View Transitions (older iOS, reduced motion) it just opens.
 */
export function morph(from: HTMLElement | null, open: () => void) {
  if (!from) return open();
  from.style.viewTransitionName = MORPH;
  const vt = startVT(() => {
    from.style.viewTransitionName = "";
    flushSync(open);
  });
  if (!vt) {
    from.style.viewTransitionName = "";
    open();
  }
}

/** The reverse: what was opened shrinks back into the thing it came from. */
export function morphBack(to: HTMLElement | null, close: () => void) {
  if (!to) return close();
  const vt = startVT(() => {
    flushSync(close);
    to.style.viewTransitionName = MORPH;
  });
  if (!vt) return close();
  void vt.finished.finally(() => {
    to.style.viewTransitionName = "";
  });
}

const ACTIVE = ':scope > [aria-current="page"], :scope > [aria-current="true"], :scope > [aria-selected="true"], :scope > [aria-checked="true"], :scope > [aria-pressed="true"]';

/**
 * The selected pill of a segmented control, as one shape that slides to the new choice
 * (the same element moves; nothing fades out and in). Put it first inside a `glide` container;
 * the active option drops its own background. It follows the aria state, so it moves the moment
 * the option says it's selected.
 */
export function Glider({ className }: { className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    let shown = false;
    const place = (animate: boolean) => {
      const active = parent.querySelector<HTMLElement>(ACTIVE);
      if (!active) {
        el.style.opacity = "0";
        shown = false;
        return;
      }
      el.style.transition = animate && shown ? "" : "none";
      el.style.opacity = "1";
      el.style.width = `${active.offsetWidth}px`;
      el.style.height = `${active.offsetHeight}px`;
      el.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
      shown = true;
    };
    place(false);
    const mo = new MutationObserver(() => place(true));
    mo.observe(parent, { subtree: true, attributes: true, attributeFilter: ["aria-current", "aria-selected", "aria-checked", "aria-pressed"], childList: true });
    const ro = new ResizeObserver(() => place(false));
    ro.observe(parent);
    return () => {
      mo.disconnect();
      ro.disconnect();
    };
  }, []);
  return <span ref={ref} aria-hidden className={cn("glider", className)} />;
}
