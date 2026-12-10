"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { shortDay } from "@/lib/dates";
import { MUSCLE_LABEL, REGION_LABEL, formatSets, type MuscleVolume as MuscleRow, type Region, type WeekVolume } from "@/lib/muscle-volume";

/**
 * Weekly volume per muscle group: sets this week (or last), each group's change, and a tap to see
 * the muscles inside it. The headline is sets logged; group numbers are muscle credit (one set can
 * count toward several muscles). This week so far is compared with last week up to the same day,
 * never with a whole week. Each set is drawn as a plate slice; two marks show 10 and 20 sets.
 */
export function MuscleVolume({ weeks, soFar, className }: { weeks: WeekVolume[]; soFar?: WeekVolume; className?: string }) {
  const [back, setBack] = useState(0); // 0 = this week, 1 = last week
  const [open, setOpen] = useState<Region | null>(null);
  const [openMuscle, setOpenMuscle] = useState<string | null>(null);
  const i = weeks.length - 1 - back;
  const week = weeks[i];
  // This week: compare with last week up to today. Last week: with the whole week before.
  const prev = back === 0 && soFar ? soFar : weeks[i - 1];
  const vs = back === 0 && soFar ? "vs same point last week" : "vs the week before";
  if (!week) return null;
  const max = Math.ceil(Math.max(20, ...week.regions.map((r) => r.sets), ...week.regions.flatMap((r) => r.muscles.map((m) => m.sets))));

  return (
    <section className={cn("glass-flat rounded-[18px] px-4 pt-3.5 pb-2", className)} aria-labelledby="volume-heading">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="volume-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
            Weekly volume
          </h2>
          <p className="text-[13px] text-fg-2">
            <span className="num font-semibold text-fg">{formatSets(week.total)}</span> sets logged{back === 0 ? " so far" : ""}
            {prev ? <Delta now={week.total} before={prev.total} vs={vs} /> : null}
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
                  <Bar value={r.sets} max={max} strong />
                  <span className="num w-9 shrink-0 text-right text-[15px] font-semibold">{formatSets(r.sets)}</span>
                  <span className="w-9 shrink-0 text-right text-[12px]">{prev ? <Change now={r.sets} before={was} vs={vs} /> : null}</span>
                  <ChevronDown size={15} aria-hidden className={cn("shrink-0 text-fg-3 transition-transform duration-200", expanded && "rotate-180")} />
                </button>
                {expanded ? (
                  <ul id={`muscles-${r.region}`} aria-label={`${REGION_LABEL[r.region]} muscles`} className="mb-2 ml-3 border-l border-white/10 pl-3">
                    {r.muscles.map((m) => (
                      <MuscleItem key={m.muscle} m={m} max={max} open={openMuscle === m.muscle} onToggle={() => setOpenMuscle(openMuscle === m.muscle ? null : m.muscle)} />
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <p className="pb-1.5 pt-1 text-[12px] text-fg-3">
        Group numbers are muscle credit: a set counts 1 for the muscles it mainly trains and ½ for ones it also works, so they add up to more than your sets.
        The marks show 10 and 20 sets. Tap a group, then a muscle, to see which sets count.
      </p>
    </section>
  );
}

const HALF = (w: number) => (w === 0.5 ? "½" : formatSets(w));

/** One muscle: its sets, and on tap the exercises behind the number. */
function MuscleItem({ m, max, open, onToggle }: { m: MuscleRow; max: number; open: boolean; onToggle: () => void }) {
  const has = m.from.length > 0;
  const row = (
    <>
      <span className="w-[86px] shrink-0 text-[13px] text-fg-2">{MUSCLE_LABEL[m.muscle]}</span>
      <Bar value={m.sets} max={max} />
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

/**
 * One plate slice per set (a short slice for half a set), on a fixed scale of `max` slots, with marks
 * at 10 and 20 sets. Credit can come in quarters (a left/right set of a helper muscle), so it's drawn
 * to the nearest half.
 */
function Bar({ value, max: slots, strong = false }: { value: number; max: number; strong?: boolean }) {
  const shown = Math.round(value * 2) / 2;
  const whole = Math.min(Math.floor(shown), slots);
  const half = shown % 1 !== 0 && whole < slots;
  return (
    <span aria-hidden className="relative grid h-[18px] min-w-0 flex-1 items-center gap-[1.5px]" style={{ gridTemplateColumns: `repeat(${slots}, minmax(0, 1fr))` }}>
      {Array.from({ length: whole + (half ? 1 : 0) }, (_, k) => (
        <span key={k} className={cn("block max-w-[5px] rounded-[1.5px]", k === whole ? "h-[9px]" : "h-full", strong ? "bg-accent" : "bg-accent/55")} />
      ))}
      {[10, 20].map((n) =>
        n < slots ? <span key={n} className="absolute -bottom-[3px] -top-[3px] w-px bg-fg/25" style={{ left: `calc(${(n / slots) * 100}% - 1px)` }} /> : null,
      )}
    </span>
  );
}

function Change({ now, before, vs }: { now: number; before: number; vs: string }) {
  const d = now - before;
  if (Math.abs(d) < 0.5) return <span className="text-fg-3">–</span>;
  return (
    <span className={d > 0 ? "text-success" : "text-fg-3"} aria-label={`${d > 0 ? "up" : "down"} ${formatSets(Math.abs(d))} ${vs}`}>
      {d > 0 ? "+" : "−"}
      {formatSets(Math.abs(d))}
    </span>
  );
}

function Delta({ now, before, vs }: { now: number; before: number; vs: string }) {
  const d = now - before;
  if (!before || Math.abs(d) < 0.5) return null;
  return (
    <span className={d > 0 ? "text-success" : "text-fg-3"}>
      {" "}
      · {d > 0 ? "+" : "−"}
      {formatSets(Math.abs(d))} {vs}
    </span>
  );
}
