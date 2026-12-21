"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const pad = (n: number) => String(n).padStart(2, "0");
const monthKey = (y: number, m: number) => `${y}-${pad(m + 1)}`;

/**
 * Training days as a month calendar (Monday first): a filled day for every day you logged a set,
 * today outlined. Arrows step back through earlier months, never past the first month you trained
 * or forward past this one. `days` and `today` are YYYY-MM-DD in your time zone.
 */
export function ConsistencyCalendar({ days, today, streak }: { days: string[]; today: string; streak: number }) {
  const trained = useMemo(() => new Set(days), [days]);
  const [ty, tm] = [Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1];
  const earliest = days.length ? days.reduce((a, b) => (b < a ? b : a)).slice(0, 7) : monthKey(ty, tm);
  const [back, setBack] = useState(0);
  const y = ty + Math.floor((tm - back) / 12);
  const m = (((tm - back) % 12) + 12) % 12;
  const key = monthKey(y, m);
  const label = new Date(Date.UTC(y, m, 15)).toLocaleDateString("en-US", { month: "long", year: y === ty ? undefined : "numeric", timeZone: "UTC" });
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7; // blanks before the 1st (Monday first)
  const cells = Array.from({ length: count }, (_, i) => `${key}-${pad(i + 1)}`);
  const n = cells.filter((d) => trained.has(d)).length;

  return (
    <section aria-labelledby="consistency-heading">
      <div className="flex items-center justify-between gap-2 px-1 flat:px-0">
        <h2 id="consistency-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
          Consistency
        </h2>
        <div className="-mr-2 flex items-center">
          <button type="button" aria-label="Previous month" disabled={key <= earliest} onClick={() => setBack(back + 1)} className="tap grid size-8 place-items-center rounded-full text-fg-2 hover:text-fg disabled:opacity-30">
            <ChevronLeft size={17} />
          </button>
          <span className="min-w-[72px] text-center text-[13px] font-medium">{label}</span>
          <button type="button" aria-label="Next month" disabled={back === 0} onClick={() => setBack(back - 1)} className="tap grid size-8 place-items-center rounded-full text-fg-2 hover:text-fg disabled:opacity-30">
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <p className="px-1 flat:px-0 text-[13px] text-fg-2">
        <span className="num font-semibold text-fg">{n}</span> training {n === 1 ? "day" : "days"} {back === 0 ? "this month" : `in ${label}`}
        {streak > 1 ? (
          <>
            , <span className="num font-semibold text-fg">{streak}</span> weeks in a row
          </>
        ) : null}
      </p>
      <div className="mx-auto mt-1.5 grid max-w-[280px] grid-cols-7 gap-y-0.5 text-center" role="grid" aria-label={`Training days in ${label}`}>
        {WEEKDAYS.map((d, i) => (
          <span key={i} role="columnheader" className="pb-0.5 text-[10px] font-medium text-fg-3">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {cells.map((d) => {
          const on = trained.has(d);
          const future = d > today;
          return (
            <span key={d} role="gridcell" aria-label={`${d.slice(8).replace(/^0/, "")}: ${future ? "upcoming" : on ? "trained" : "rest"}`} className="grid place-items-center">
              <span
                className={cn(
                  "num grid size-[26px] place-items-center rounded-full text-[12px]",
                  on ? "bg-accent-fill font-semibold text-[var(--color-accent-ink)]" : future ? "text-fg-3/50" : "text-fg-2",
                  d === today && (on ? "ring-2 ring-accent ring-offset-1 ring-offset-bg" : "ring-[1.5px] ring-fg/40"),
                )}
              >
                {Number(d.slice(8))}
              </span>
            </span>
          );
        })}
      </div>
    </section>
  );
}
