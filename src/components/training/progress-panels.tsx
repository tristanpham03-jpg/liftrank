import { cn } from "@/lib/cn";
import { shortDay } from "@/lib/dates";
import { formatSets, weekStart, type WeekVolume } from "@/lib/muscle-volume";

/**
 * Sets logged per week, the last several weeks, as columns (this week last, in the accent).
 * The average covers finished weeks only, from the first week you logged anything.
 */
export function WeeklyTrend({ weeks }: { weeks: WeekVolume[] }) {
  const max = Math.max(1, ...weeks.map((w) => w.total));
  const firstUsed = weeks.findIndex((w) => w.total > 0);
  const done = firstUsed < 0 ? [] : weeks.slice(firstUsed, -1);
  const avg = done.length ? done.reduce((n, w) => n + w.total, 0) / done.length : 0;
  return (
    <section aria-labelledby="trend-heading">
      <div className="flex items-baseline justify-between gap-3 px-1 flat:px-0">
        <h2 id="trend-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
          Sets per week
        </h2>
        {done.length ? (
          <span className="text-[13px] text-fg-2">
            Avg <span className="num font-semibold text-fg">{formatSets(Math.round(avg * 2) / 2)}</span> over {done.length} finished {done.length === 1 ? "week" : "weeks"}
          </span>
        ) : null}
      </div>
      <ol className="mt-2 flex h-[84px] items-end justify-between gap-1 border-b border-fg/15 px-1 [--col:60px] flat:mt-3 flat:h-[118px] flat:gap-2 flat:border-0 flat:px-0 flat:[--col:92px]" aria-label="Sets logged per week, oldest first">
        {weeks.map((w, i) => {
          const last = i === weeks.length - 1;
          return (
            <li key={w.start} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" aria-label={`Week of ${shortDay(w.start)}: ${formatSets(w.total)} sets${last ? " so far" : ""}`}>
              <span className={cn("num text-[11px]", last ? "font-semibold text-fg" : "text-fg-3")}>{w.total ? formatSets(w.total) : ""}</span>
              <span
                aria-hidden
                className={cn("w-full max-w-[18px] rounded-t-[3px] flat:max-w-none flat:rounded-[9px]", last ? "bg-accent" : "bg-fg/15 flat:bg-accent-fill [[data-look=dark]_&]:flat:bg-accent/30")}
                style={{ height: w.total ? `max(3px, calc(var(--col) * ${w.total / max}))` : 0 }}
              />
            </li>
          );
        })}
      </ol>
      <div aria-hidden className="mt-1.5 flex justify-between px-1 text-[11px] flat:px-0 text-fg-3">
        <span>{shortDay(weeks[0].start)}</span>
        <span>This week so far</span>
      </div>
    </section>
  );
}

const shiftDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Weeks in a row with at least one training day, counting this week only if it has one. */
export function weekStreak(days: Set<string>, today: string): number {
  const weeks = new Set([...days].map(weekStart));
  let w = weekStart(today);
  if (!weeks.has(w)) w = shiftDays(w, -7);
  let n = 0;
  while (weeks.has(w)) {
    n++;
    w = shiftDays(w, -7);
  }
  return n;
}
