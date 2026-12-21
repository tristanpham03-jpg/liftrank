"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { ChevronDown } from "lucide-react";
import { ExercisePicker } from "@/components/lifts/exercise-picker";
import { cn } from "@/lib/cn";
import { Glider } from "@/components/ui/motion";
import { shortDay } from "@/lib/dates";
import { METRIC_LABEL, RANGE_LABEL, inRange, metricsFor, series, sidesIn, type Metric, type PSet, type Point, type Range } from "@/lib/progress";
import { formatNumber } from "@/lib/scoring";
import type { Side } from "@/lib/training";
import type { Exercise, WeightUnit } from "@/lib/types";
import { getProgressSets } from "./actions";

/**
 * One exercise's history as a chart: pick the exercise (searchable), the
 * metric that makes sense for it, the side, and the range. Other exercises
 * load on demand, so the page never waits for them.
 */
export function ProgressChart({
  exercises,
  initial,
  unit,
  today,
}: {
  exercises: Exercise[];
  initial: { exerciseId: string; sets: PSet[] };
  unit: WeightUnit;
  today: string;
}) {
  const [exerciseId, setExerciseId] = useState(initial.exerciseId);
  const [cache, setCache] = useState<Record<string, PSet[]>>({ [initial.exerciseId]: initial.sets });
  const [metric, setMetric] = useState<Metric | null>(null);
  const [side, setSide] = useState<Side | null | undefined>(undefined);
  const [range, setRange] = useState<Range>("3m");
  const [failed, setFailed] = useState(false);
  const [loading, start] = useTransition();

  const exercise = exercises.find((e) => e.id === exerciseId)!;
  const sets = cache[exerciseId];
  const metrics = useMemo(() => (sets ? metricsFor(exercise.ranking_method, sets) : []), [sets, exercise]);
  const sides = useMemo(() => (sets ? sidesIn(sets) : []), [sets]);
  const m: Metric = metric && metrics.includes(metric) ? metric : (metrics.includes("e1rm") ? "e1rm" : metrics[0]) ?? "reps";
  // Default to the side you trained most recently, so newer left/right sets aren't hidden behind an older "both sides" line.
  const latestSide = useMemo(() => (sets?.length ? sets.reduce((a, b) => (b.local_date >= a.local_date ? b : a)).side ?? null : null), [sets]);
  const sd: Side | null = side !== undefined && sides.includes(side) ? side : sides.includes(latestSide) ? latestSide : (sides[0] ?? null);
  const all = useMemo(() => (sets ? series(sets, exercise.ranking_method, unit, m, sd) : []), [sets, exercise, unit, m, sd]);
  const points = inRange(all, range, today);

  const choose = (e: Exercise) => {
    setExerciseId(e.id);
    setFailed(false);
    if (cache[e.id]) return;
    start(async () => {
      const res = await getProgressSets(e.id).catch(() => null);
      if (res) setCache((c) => ({ ...c, [e.id]: res }));
      else setFailed(true);
    });
  };

  const suffix = m === "weight" || m === "e1rm" ? ` ${unit}${m === "weight" && exercise.weight_convention === "per_dumbbell" ? " each" : ""}` : m === "volume" ? (metrics.includes("weight") ? ` ${unit}` : " reps") : m === "reps" ? " reps" : "";
  const prefix = (m === "weight" || m === "e1rm") && exercise.ranking_method === "added_load_e1rm" ? "+" : "";
  const fmt = (v: number) => `${prefix}${formatNumber(v)}${suffix}`;
  const pill = (on: boolean) =>
    cn("h-8 whitespace-nowrap rounded-full px-3 text-[13px] font-medium", on ? "text-[var(--color-accent-ink)]" : "text-fg-3 hover:text-fg-2");

  return (
    <div className="flush glass-flat rounded-[18px] p-3.5 flat:border-t-0 flat:px-4 flat:pt-0" data-testid="progress-chart">
      <div className="flex items-center gap-2">
        <ExercisePicker
          catalog={exercises}
          value={exercise}
          onSelect={choose}
          title="Choose an exercise"
          trigger={
            <button
              type="button"
              aria-label={`Exercise: ${exercise.name}. Change`}
              className="flex min-h-10 min-w-0 flex-1 items-center gap-1.5 rounded-[12px] border border-white/10 bg-white/[0.04] px-3 py-1.5 text-left font-semibold"
            >
              <span className="line-clamp-2 min-w-0 flex-1 leading-snug">{exercise.name}</span>
              <ChevronDown size={16} className="shrink-0 text-fg-3" aria-hidden />
            </button>
          }
        />
        <Link href={`/training/exercise/${exercise.slug}`} className="tap shrink-0 text-[13px] text-fg-2 hover:text-fg">
          History
        </Link>
      </div>

      <div className="glide -mx-1 mt-2.5 flex flex-wrap items-center gap-x-1 gap-y-1" role="group" aria-label="Metric">
        <Glider className="rounded-full bg-accent-fill" />
        {metrics.map((x) => (
          <button key={x} type="button" aria-pressed={x === m} onClick={() => setMetric(x)} className={pill(x === m)}>
            {METRIC_LABEL[x]}
          </button>
        ))}
      </div>
      {sides.length > 1 ? (
        <div className="glide -mx-1 mt-1 flex gap-1" role="group" aria-label="Side">
          <Glider className="rounded-full bg-accent-fill" />
          {sides.map((x) => (
            <button key={x ?? "both"} type="button" aria-pressed={x === sd} onClick={() => setSide(x)} className={pill(x === sd)}>
              {x === "left" ? "Left" : x === "right" ? "Right" : "Both sides"}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-3" aria-busy={loading || undefined}>
        {!sets ? (
          <p className="py-10 text-center text-sm text-fg-3">{failed ? "Couldn't load this exercise. Try again." : "Loading…"}</p>
        ) : points.length >= 2 ? (
          <Chart points={points} fmt={fmt} />
        ) : points.length === 1 ? (
          <p className="py-8 text-center text-sm text-fg-2">
            {fmt(points[0].value)} on {shortDay(points[0].date)}. Log it on another day to see a trend{range === "all" ? "" : ", or widen the range"}.
          </p>
        ) : (
          <p className="py-8 text-center text-sm text-fg-2">
            {all.length ? "Nothing in this range. Try a wider one." : m === "rir" ? "No RIR recorded for this exercise yet." : "No sets for this yet."}
          </p>
        )}
      </div>

      <div className="glide mt-2 flex justify-end gap-1" role="group" aria-label="Range">
        <Glider className="rounded-full bg-accent-fill" />
        {(Object.keys(RANGE_LABEL) as Range[]).map((r) => (
          <button key={r} type="button" aria-pressed={r === range} onClick={() => setRange(r)} className={pill(r === range)}>
            {RANGE_LABEL[r]}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The line for one exercise and metric: accent line over a soft fill, the values on the gridlines,
 * the best day marked, and a summary underneath. Touch or hover the chart to read any day.
 */
function Chart({ points, fmt }: { points: Point[]; fmt: (v: number) => string }) {
  const [active, setActive] = useState<number | null>(null);
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  // A little headroom so the line never sits on the frame.
  const pad = (hi - lo || Math.max(hi, 1)) * 0.12;
  const min = lo - pad;
  const max = hi + pad;
  const t0 = Date.parse(points[0].date);
  const t1 = Date.parse(points[points.length - 1].date);
  const fx = (d: string) => (t1 === t0 ? 0.5 : (Date.parse(d) - t0) / (t1 - t0));
  const fy = (v: number) => 1 - (v - min) / (max - min);
  const W = 1000;
  const H = 400;
  const line = points.map((p) => `${fx(p.date) * W},${fy(p.value) * H}`).join(" ");
  const bestI = values.lastIndexOf(hi);
  const lastI = points.length - 1;
  const shown = points[active ?? lastI];
  const first = points[0];
  const change = shown.value - first.value;
  const pct = first.value ? Math.round((change / first.value) * 100) : null;
  const ticks = [hi, (hi + lo) / 2, lo].filter((v, i, a) => a.indexOf(v) === i);

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = (e.clientX - r.left) / r.width;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(fx(points[i].date) - f) < Math.abs(fx(points[best].date) - f)) best = i;
    setActive(best);
  };

  const dot = (i: number, cls: string) => (
    <span
      aria-hidden
      className={cn("pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full", cls)}
      style={{ left: `${fx(points[i].date) * 100}%`, top: `${fy(points[i].value) * 100}%` }}
    />
  );

  return (
    <figure>
      <div className="flex items-end justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <p className="num text-[28px] leading-none text-accent">{fmt(shown.value)}</p>
          <p className="mt-1 text-[12px] text-fg-3">{active === null ? `Latest · ${shortDay(shown.date)}` : shortDay(shown.date)}</p>
        </div>
        {active === 0 ? null : (
          <span className={cn("rounded-full px-2 py-0.5 text-[12px] font-semibold tabular", change > 0 ? "bg-success/10 text-success" : change < 0 ? "bg-danger/10 text-danger" : "bg-white/[0.06] text-fg-3")}>
            {change === 0 ? "No change" : `${change > 0 ? "+" : "−"}${formatNumber(Math.abs(Math.round(change * 10) / 10))}${pct ? ` (${change > 0 ? "+" : "−"}${Math.abs(pct)}%)` : ""}`} since {shortDay(first.date)}
          </span>
        )}
      </div>

      <div
        className="relative mt-3 ml-10 mr-1.5 h-[168px] touch-pan-y select-none"
        onPointerDown={pick}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons ? pick(e) : undefined)}
        onPointerLeave={() => setActive(null)}
        onPointerUp={(e) => (e.pointerType === "mouse" ? undefined : setActive(null))}
        role="img"
        aria-label={`From ${fmt(first.value)} on ${shortDay(first.date)} to ${fmt(points[lastI].value)} on ${shortDay(points[lastI].date)}; best ${fmt(hi)} on ${shortDay(points[bestI].date)}`}
      >
        {ticks.map((v) => (
          <div key={v} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-white/[0.08]" style={{ top: `${fy(v) * 100}%` }}>
            <span className="absolute right-full mr-2 -translate-y-1/2 whitespace-nowrap text-[11px] text-fg-3 tabular">{fmt(v).split(" ")[0]}</span>
          </div>
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="progress-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--color-accent)" stopOpacity={0.22} />
              <stop offset="1" stopColor="var(--color-accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <polygon points={`${fx(first.date) * W},${H} ${line} ${fx(points[lastI].date) * W},${H}`} fill="url(#progress-fill)" />
          <polyline points={line} fill="none" stroke="var(--color-accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {points.length <= 40 ? points.map((p, i) => (i === bestI || i === lastI ? null : <span key={p.date}>{dot(i, "size-[5px] bg-accent/60")}</span>)) : null}
        {bestI !== lastI ? dot(bestI, "size-[11px] border-2 border-accent bg-[var(--color-bg)]") : null}
        {dot(lastI, "size-[11px] bg-accent ring-4 ring-accent/20")}
        {bestI !== lastI ? (
        <span
            aria-hidden
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-full bg-accent-fill px-1.5 text-[10px] font-semibold text-[var(--color-accent-ink)]"
            style={{ left: `${Math.min(Math.max(fx(points[bestI].date), 0.06), 0.94) * 100}%`, top: `${fy(hi) * 100}%` }}
          >
            Best
          </span>
        ) : null}
        {active !== null ? (
          <>
            <span aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-accent/40" style={{ left: `${fx(shown.date) * 100}%` }} />
            {dot(active, "size-[13px] border-2 border-[var(--color-bg)] bg-accent")}
          </>
        ) : null}
      </div>
      <figcaption className="mt-1.5 ml-10 mr-1.5 flex justify-between text-[12px] text-fg-3 tabular">
        <span>{shortDay(first.date)}</span>
        <span>{shortDay(points[lastI].date)}</span>
      </figcaption>

      <dl className="mt-3 grid grid-cols-3 divide-x divide-white/[0.08] rounded-[14px] bg-accent/[0.07] py-2.5 text-center">
        <div>
          <dt className="text-[11px] text-fg-3">Best</dt>
          <dd className="num text-[15px] text-fg">{fmt(hi)}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-fg-3">Days logged</dt>
          <dd className="num text-[15px] text-fg">{points.length}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-fg-3">Best on</dt>
          <dd className="num text-[15px] text-fg">{shortDay(points[bestI].date)}</dd>
        </div>
      </dl>
    </figure>
  );
}
