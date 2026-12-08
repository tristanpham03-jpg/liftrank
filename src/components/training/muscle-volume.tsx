"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { shortDay } from "@/lib/dates";
import { MUSCLE_LABEL, REGION_LABEL, formatSets, type MuscleVolume as MuscleRow, type Region, type WeekVolume } from "@/lib/muscle-volume";

/**
 * Weekly volume per muscle group: hard sets this week (or last), each region's
 * change from the week before, and a tap to see the muscles inside it. Bars
 * share one scale; the faint band marks 10–20 sets, a common weekly target.
 */
export function MuscleVolume({ weeks, className }: { weeks: WeekVolume[]; className?: string }) {
  const [back, setBack] = useState(0); // 0 = this week, 1 = last week
  const [open, setOpen] = useState<Region | null>(null);
  const [openMuscle, setOpenMuscle] = useState<string | null>(null);
  const i = weeks.length - 1 - back;
  const week = weeks[i];
  const prev = weeks[i - 1];
  if (!week) return null;
  const max = Math.max(20, ...week.regions.map((r) => r.sets), ...week.regions.flatMap((r) => r.muscles.map((m) => m.sets)));
  const pct = (n: number) => `${Math.min(100, (n / max) * 100)}%`;

  return (
    <section className={cn("glass-flat rounded-[18px] px-4 pt-3.5 pb-2", className)} aria-labelledby="volume-heading">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="volume-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
            Weekly volume
          </h2>
          <p className="text-[13px] text-fg-2">
            <span className="num font-semibold text-fg">{formatSets(week.total)}</span> sets
            {prev ? <Delta now={week.total} before={prev.total} /> : null}
          </p>
          <p className="text-[12px] text-fg-3">Week of {shortDay(week.start)}</p>
        </div>
        <div role="radiogroup" aria-label="Week" className="flex shrink-0 rounded-full border border-white/10 p-0.5 text-[12px] font-medium">
          {(["This week", "Last week"] as const).map((label, b) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={back === b}
              disabled={b > weeks.length - 1}
              onClick={() => setBack(b)}
              className={cn("h-8 rounded-full px-3", back === b ? "bg-white/[0.12] text-fg" : "text-fg-2 hover:text-fg")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {week.total === 0 ? (
        <p className="py-4 text-[14px] text-fg-2">{back ? "No sets logged last week." : "No sets logged yet this week. Your sets per muscle group show up here as you train."}</p>
      ) : (
        <ul className="mt-2" aria-label="Sets per muscle group">
          {week.regions.map((r) => {
            const was = prev?.regions.find((p) => p.region === r.region)?.sets ?? 0;
            const expanded = open === r.region;
            return (
              <li key={r.region} className="border-t border-white/[0.05] first:border-t-0">
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`muscles-${r.region}`}
                  onClick={() => setOpen(expanded ? null : r.region)}
                  className="flex min-h-11 w-full items-center gap-3 py-2 text-left"
                >
                  <span className="w-[74px] shrink-0 text-[14px] font-medium">{REGION_LABEL[r.region]}</span>
                  <Bar value={r.sets} pct={pct} strong />
                  <span className="num w-9 shrink-0 text-right text-[15px] font-semibold">{formatSets(r.sets)}</span>
                  <span className="w-9 shrink-0 text-right text-[12px]">{prev ? <Change now={r.sets} before={was} /> : null}</span>
                  <ChevronDown size={15} aria-hidden className={cn("shrink-0 text-fg-3 transition-transform duration-200", expanded && "rotate-180")} />
                </button>
                {expanded ? (
                  <ul id={`muscles-${r.region}`} aria-label={`${REGION_LABEL[r.region]} muscles`} className="mb-2 ml-3 border-l border-white/10 pl-3">
                    {r.muscles.map((m) => (
                      <MuscleItem key={m.muscle} m={m} pct={pct} open={openMuscle === m.muscle} onToggle={() => setOpenMuscle(openMuscle === m.muscle ? null : m.muscle)} />
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <p className="pb-1.5 pt-1 text-[12px] text-fg-3">A set counts 1 for the muscles an exercise mainly trains and ½ for ones it also works. Tap a group, then a muscle, to see which sets count.</p>
    </section>
  );
}

const HALF = (w: number) => (w === 0.5 ? "½" : formatSets(w));

/** One muscle: its sets, and on tap the exercises behind the number. */
function MuscleItem({ m, pct, open, onToggle }: { m: MuscleRow; pct: (n: number) => string; open: boolean; onToggle: () => void }) {
  const has = m.from.length > 0;
  const row = (
    <>
      <span className="w-[86px] shrink-0 text-[13px] text-fg-2">{MUSCLE_LABEL[m.muscle]}</span>
      <Bar value={m.sets} pct={pct} />
      <span className="num w-9 shrink-0 text-right text-[13px]">{formatSets(m.sets)}</span>
      <span className="flex w-[51px] shrink-0 justify-end pr-[3px]">
        {has ? <ChevronDown size={13} aria-hidden className={cn("text-fg-3 transition-transform duration-200", open && "rotate-180")} /> : null}
      </span>
    </>
  );
  return (
    <li>
      {has ? (
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-9 w-full items-center gap-3 py-1 text-left">
          {row}
        </button>
      ) : (
        <div className="flex min-h-9 items-center gap-3 py-1">{row}</div>
      )}
      {open && has ? (
        <ul aria-label={`Sets counted for ${MUSCLE_LABEL[m.muscle]}`} className="mb-1.5 space-y-1 rounded-[10px] bg-white/[0.04] px-3 py-2 text-[12px]">
          {m.from.map((c) => (
            <li key={c.exerciseId} className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              <span className="shrink-0 text-fg-3">
                {formatSets(c.sets)} {c.sets === 1 ? "set" : "sets"} × {HALF(c.weight)}
              </span>
              <span className="num w-8 shrink-0 text-right">{formatSets(c.total)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function Bar({ value, pct, strong = false }: { value: number; pct: (n: number) => string; strong?: boolean }) {
  return (
    <span aria-hidden className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
      {/* 10–20 sets */}
      <span className="absolute inset-y-0 bg-white/[0.05]" style={{ left: pct(10), width: `calc(${pct(20)} - ${pct(10)})` }} />
      <span className={cn("absolute inset-y-0 left-0 rounded-full", strong ? "bg-ice" : "bg-ice/60")} style={{ width: pct(value) }} />
    </span>
  );
}

function Change({ now, before }: { now: number; before: number }) {
  const d = now - before;
  if (Math.abs(d) < 0.5) return <span className="text-fg-3">–</span>;
  return (
    <span className={d > 0 ? "text-success" : "text-fg-3"} aria-label={`${d > 0 ? "up" : "down"} ${formatSets(Math.abs(d))} from the week before`}>
      {d > 0 ? "+" : "−"}
      {formatSets(Math.abs(d))}
    </span>
  );
}

function Delta({ now, before }: { now: number; before: number }) {
  const d = now - before;
  if (!before || Math.abs(d) < 0.5) return null;
  return (
    <span className={d > 0 ? "text-success" : "text-fg-3"}>
      {" "}
      · {d > 0 ? "+" : "−"}
      {formatSets(Math.abs(d))} vs prior week
    </span>
  );
}
