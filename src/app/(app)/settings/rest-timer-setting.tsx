"use client";

import { useState, useTransition } from "react";
import { setRestTimer } from "@/app/(app)/training/actions";
import { cn } from "@/lib/cn";

const OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: "Off" },
  { value: 60, label: "1:00" },
  { value: 90, label: "1:30" },
  { value: 120, label: "2:00" },
  { value: 180, label: "3:00" },
  { value: 300, label: "5:00" },
];

/** The optional rest timer (saves right away). Off: the workout shows time since your last set instead. */
export function RestTimerSetting({ initial }: { initial: number | null }) {
  const [value, setValue] = useState<number | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  // A length saved that isn't one of the buttons still shows (as its own choice) rather than looking like Off.
  const options = value != null && !OPTIONS.some((o) => o.value === value) ? [...OPTIONS, { value, label: `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}` }] : OPTIONS;
  return (
    <section className="flush glass mt-4 flat:-mt-px rounded-[var(--radius-panel)] p-5 flat:px-4" aria-labelledby="rest-heading">
      <h2 id="rest-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
        Rest timer
      </h2>
      <p className="mt-1 text-sm text-fg-3">
        Counts down after each set and buzzes when it’s time for the next one. You can add or take off 15 seconds, or skip, as you go. Off shows the time since your last set.
      </p>
      <div role="group" aria-labelledby="rest-heading" className="mt-3 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => {
              const before = value;
              setValue(o.value);
              setError(null);
              start(async () => {
                const res = await setRestTimer(o.value);
                if (!res.ok) {
                  setValue(before);
                  setError(res.error);
                }
              });
            }}
            className={cn(
              "h-11 min-w-16 rounded-full border px-4 text-[15px] font-semibold tabular transition-colors",
              value === o.value ? "border-transparent bg-accent-fill text-accent-ink" : "border-white/10 bg-white/[0.05] text-fg-2 hover:text-fg",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
    </section>
  );
}
