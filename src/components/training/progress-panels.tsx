import { cn } from "@/lib/cn";
import { shortDay } from "@/lib/dates";
import { formatSets, weekStart, type WeekVolume } from "@/lib/muscle-volume";

/** Sets per week, the last several weeks, as columns (this week last, highlighted). */
export function WeeklyTrend({ weeks }: { weeks: WeekVolume[] }) {
  const max = Math.max(1, ...weeks.map((w) => w.total));
  const avg = weeks.length > 1 ? weeks.slice(0, -1).reduce((n, w) => n + w.total, 0) / (weeks.length - 1) : 0;
  return (
    <section className="glass-flat rounded-[18px] px-4 pt-3.5 pb-3" aria-labelledby="trend-heading">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="trend-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
          Sets per week
        </h2>
        <span className="text-[13px] text-fg-2">
          Avg <span className="num font-semibold text-fg">{formatSets(Math.round(avg * 2) / 2)}</span>
        </span>
      </div>
      <ol className="mt-3 flex h-[120px] items-end gap-1.5" aria-label="Sets per week, oldest first">
        {weeks.map((w, i) => {
          const last = i === weeks.length - 1;
          return (
            <li key={w.start} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" aria-label={`Week of ${shortDay(w.start)}: ${formatSets(w.total)} sets`}>
              <span className={cn("num text-[11px]", last ? "text-fg" : "text-fg-3")}>{w.total ? formatSets(w.total) : ""}</span>
              <span
                aria-hidden
                className={cn("w-full rounded-[5px]", last ? "bg-ice" : "bg-white/[0.14]")}
                style={{ height: `${Math.max(w.total ? 4 : 2, (w.total / max) * 88)}px` }}
              />
            </li>
          );
        })}
      </ol>
      <div aria-hidden className="mt-1.5 flex justify-between text-[11px] text-fg-3">
        <span>{shortDay(weeks[0].start)}</span>
        <span>This week</span>
      </div>
    </section>
  );
}

/** Training days over the last weeks: one square a day, Monday at the top. */
export function ActivityGrid({ days, today, weeks = 12 }: { days: Set<string>; today: string; weeks?: number }) {
  const first = shiftDays(weekStart(today), -7 * (weeks - 1));
  const cols = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => shiftDays(first, w * 7 + d)));
  const trained = [...days].filter((d) => d >= first && d <= today).length;
  const streak = weekStreak(days, today);
  return (
    <section className="glass-flat rounded-[18px] px-4 pt-3.5 pb-3.5" aria-labelledby="consistency-heading">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="consistency-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
          Consistency
        </h2>
        <span className="text-[13px] text-fg-2">
          <span className="num font-semibold text-fg">{trained}</span> days in {weeks} weeks
          {streak > 1 ? (
            <>
              {" "}
              · <span className="num font-semibold text-fg">{streak}</span>-week streak
            </>
          ) : null}
        </span>
      </div>
      <div className="mt-3 grid gap-[4px]" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }} role="img" aria-label={`${trained} training days in the last ${weeks} weeks`}>
        {cols.map((col, w) => (
          <div key={w} className="grid gap-[4px]">
            {col.map((d) => (
              <span
                key={d}
                title={shortDay(d)}
                className={cn("h-3 w-full rounded-[3px]", d > today ? "bg-transparent" : days.has(d) ? "bg-ice" : "bg-white/[0.06]", d === today && "ring-1 ring-white/40")}
              />
            ))}
          </div>
        ))}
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
