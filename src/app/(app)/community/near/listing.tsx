"use client";

import { useState, useTransition } from "react";
import { Switch } from "radix-ui";
import { segment } from "@/app/(app)/photos/photo-details";
import { setNearMe } from "./actions";

type Show = "gym" | "city" | null;

/** Being found here: off until you turn it on, and exactly what others see is spelled out. */
export function NearListing({ initial, gym, city }: { initial: Show; gym: string; city: string }) {
  const [show, setShow] = useState<Show>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const change = (next: Show) => {
    const before = show;
    setError(null);
    setShow(next);
    start(async () => {
      const r = await setNearMe(next);
      if (r.ok) return;
      setShow(before);
      setError(r.error);
    });
  };
  return (
    <section className="glass mb-6 rounded-[var(--radius-panel)] p-4" aria-label="Your listing">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="near-listed" className="font-semibold">
          Show me here
        </label>
        <Switch.Root
          id="near-listed"
          checked={show !== null}
          disabled={pending}
          onCheckedChange={(on) => change(on ? "gym" : null)}
          className="relative h-7 w-12 shrink-0 rounded-full bg-white/10 transition-colors data-[state=checked]:bg-accent-fill"
        >
          <Switch.Thumb className="block h-6 w-6 translate-x-0.5 rounded-full bg-fg transition-transform data-[state=checked]:translate-x-[22px] data-[state=checked]:bg-accent-ink" />
        </Switch.Root>
      </div>
      {show ? (
        <div className="mt-3 grid grid-cols-2 rounded-[13px] bg-fg/[0.06] p-[3px]" role="radiogroup" aria-label="What others see">
          {(["gym", "city"] as const).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={show === s} disabled={pending} onClick={() => show !== s && change(s)} className={segment(show === s)}>
              {s === "gym" ? "My gym" : "Only my city"}
            </button>
          ))}
        </div>
      ) : null}
      <p className="mt-2.5 text-sm text-fg-2" data-testid="near-explain">
        {show === null
          ? "Off. Nobody finds you here. Your phone’s location is never used."
          : show === "gym"
            ? `Anyone signed in to SBLift can find you here as training at ${gym}, ${city}.`
            : `Anyone signed in to SBLift can find you here as being in ${city}. Your gym isn’t shown here, but it still shows on your profile.`}
      </p>
      {error ? <p className="mt-2 text-sm text-danger" role="alert">{error}</p> : null}
    </section>
  );
}
