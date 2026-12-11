"use client";

import { useEffect, useSyncExternalStore } from "react";

const KEY = "sbl.welcomed";
const noSubscribe = () => () => {};
const firstTime = () => {
  try {
    return !localStorage.getItem(KEY);
  } catch {
    return false;
  }
};

/**
 * "Welcome, Tristan". The very first time the app opens on this device the words flow in letter by letter;
 * after that it's plain text, so it never slows anyone down.
 */
export function WelcomeName({ name }: { name: string }) {
  const flow = useSyncExternalStore(noSubscribe, firstTime, () => false);
  useEffect(() => {
    if (!flow) return;
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
  }, [flow]);

  const text = `Welcome, ${name}`;
  return (
    <h1 className="pt-2 text-[24px] font-bold leading-tight tracking-[-0.02em]" aria-label={text}>
      {flow
        ? [...text].map((ch, i) => (
            <span key={i} aria-hidden className="welcome-letter" style={{ animationDelay: `${120 + i * 32}ms` }}>
              {ch === " " ? " " : ch}
            </span>
          ))
        : text}
    </h1>
  );
}
