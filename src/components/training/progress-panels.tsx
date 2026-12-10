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

const WEEKDAY_LABEL = ["Mon", "", "Wed", "", "Fri", "", ""];

/** Training days over the last weeks: one square a day, Monday at the top, a month label over the week it starts in. */
export function ActivityGrid({ days, today, weeks = 12 }: { days: Set<string>; today: string; weeks?: number }) {
  const first = shiftDays(weekStart(today), -7 * (weeks - 1));
  const cols = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => shiftDays(first, w * 7 + d)));
  const trained = [...days].filter((d) => d >= first && d <= today).length;
  const streak = weekStreak(days, today);
  const month = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  return (
    <section aria-labelledby="consistency-heading">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 id="consistency-heading" className="text-[17px] font-semibold tracking-[-0.01em]">
          Consistency
        </h2>
        <span className="text-[13px] text-fg-2">
          <span className="num font-semibold text-fg">{trained}</span> training {trained === 1 ? "day" : "days"}
          {streak > 1 ? (
            <>
              , <span className="num font-semibold text-fg">{streak}</span>-week streak
            </>
          ) : null}
        </span>
      </div>
      <div className="mt-3 flex gap-2 px-1" role="img" aria-label={`${trained} training days in the last ${weeks} weeks`}>
        <div aria-hidden className="grid shrink-0 grid-rows-[14px_repeat(7,14px)] gap-[4px] text-[10px] leading-[14px] text-fg-3">
          <span />
          {WEEKDAY_LABEL.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </div>
        <div className="flex min-w-0 gap-[4px] pr-6">
          {cols.map((col, w) => {
            const label = w === 0 || month(col[0]) !== month(cols[w - 1][0]) ? month(col[0]) : "";
            return (
              <div key={w} className="grid grid-rows-[14px_repeat(7,14px)] gap-[4px]">
                <span aria-hidden className="w-[14px] overflow-visible whitespace-nowrap text-[10px] leading-[14px] text-fg-3">
                  {label}
                </span>
                {col.map((d) => (
                  <span
                    key={d}
                    title={shortDay(d)}
                    className={cn("size-[14px] rounded-[3px]", d > today ? "bg-transparent" : days.has(d) ? "bg-accent" : "bg-fg/[0.07]", d === today && "ring-[1.5px] ring-fg/50 ring-offset-1 ring-offset-bg")}
                  />
                ))}
              </div>
            );
          })}
        </div>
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
