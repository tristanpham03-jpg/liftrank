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
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 id="trend-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
          Sets per week
        </h2>
        {done.length ? (
          <span className="text-[13px] text-fg-2">
            Avg <span className="num font-semibold text-fg">{formatSets(Math.round(avg * 2) / 2)}</span> over {done.length} finished {done.length === 1 ? "week" : "weeks"}
          </span>
        ) : null}
      </div>
      <ol className="mt-3 flex h-[112px] items-end justify-between gap-1 border-b border-fg/15 px-1" aria-label="Sets logged per week, oldest first">
        {weeks.map((w, i) => {
          const last = i === weeks.length - 1;
          return (
            <li key={w.start} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" aria-label={`Week of ${shortDay(w.start)}: ${formatSets(w.total)} sets${last ? " so far" : ""}`}>
              <span className={cn("num text-[11px]", last ? "font-semibold text-fg" : "text-fg-3")}>{w.total ? formatSets(w.total) : ""}</span>
              <span
                aria-hidden
                className={cn("w-full max-w-[18px] rounded-t-[3px]", last ? "bg-accent" : "bg-fg/15")}
                style={{ height: `${w.total ? Math.max(3, (w.total / max) * 84) : 0}px` }}
              />
            </li>
          );
        })}
      </ol>
      <div aria-hidden className="mt-1.5 flex justify-between px-1 text-[11px] text-fg-3">
        <span>{shortDay(weeks[0].start)}</span>
        <span>This week so far</span>
      </div>
    </section>
  );
}

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

/**
 * Training days as a calendar: one row per week (oldest at the top, this week at the bottom),
 * Monday to Sunday across, a filled day for every day you logged a set, today outlined, and the
 * number of days trained at the end of each row.
 */
export function ActivityGrid({ days, today, weeks = 8 }: { days: Set<string>; today: string; weeks?: number }) {
  const first = shiftDays(weekStart(today), -7 * (weeks - 1));
  const rows = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => shiftDays(first, w * 7 + d)));
  const trained = [...days].filter((d) => d >= first && d <= today).length;
  const streak = weekStreak(days, today);
  return (
    <section aria-labelledby="consistency-heading">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 id="consistency-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
          Consistency
        </h2>
        <span className="text-[13px] text-fg-2">
          <span className="num font-semibold text-fg">{trained}</span> training {trained === 1 ? "day" : "days"} in {weeks} weeks
        </span>
      </div>
      {streak > 1 ? (
        <p className="mt-0.5 px-1 text-[13px] text-fg-2">
          You&apos;ve trained <span className="num font-semibold text-fg">{streak}</span> weeks in a row.
        </p>
      ) : null}
      <table className="mt-3 w-full table-fixed border-separate border-spacing-[4px]" aria-label={`Training days, the last ${weeks} weeks`}>
        <thead>
          <tr className="text-[11px] font-medium text-fg-3">
            <th scope="col" className="w-[52px] text-left font-medium">
              <span className="sr-only">Week of</span>
            </th>
            {WEEKDAYS.map((d, i) => (
              <th key={i} scope="col" className="font-medium">
                {d}
              </th>
            ))}
            <th scope="col" className="w-[44px] text-right font-medium">
              Days
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const n = row.filter((d) => d <= today && days.has(d)).length;
            const current = row.includes(today);
            return (
              <tr key={row[0]}>
                <th scope="row" className={cn("text-left text-[12px] font-normal whitespace-nowrap", current ? "font-semibold text-fg" : "text-fg-3")}>
                  {current ? "This wk" : shortDay(row[0])}
                </th>
                {row.map((d) => {
                  const on = d <= today && days.has(d);
                  return (
                    <td key={d} className="p-0">
                      <span
                        title={`${shortDay(d)}${on ? ": trained" : ""}`}
                        aria-label={`${shortDay(d)}: ${d > today ? "upcoming" : on ? "trained" : "rest"}`}
                        className={cn(
                          "mx-auto block aspect-square w-full max-w-[30px] rounded-[6px]",
                          d > today ? "border border-dashed border-fg/15" : on ? "bg-accent" : "bg-fg/[0.07]",
                          d === today && "ring-2 ring-accent ring-offset-2 ring-offset-bg",
                        )}
                      />
                    </td>
                  );
                })}
                <td className={cn("num text-right text-[13px]", n ? "text-fg" : "text-fg-3")}>{n}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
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
