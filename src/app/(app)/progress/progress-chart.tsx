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
  field = false,
}: {
  exercises: Exercise[];
  initial: { exerciseId: string; sets: PSet[] };
  unit: WeightUnit;
  today: string;
  /** Community on: drawn straight on the icy header, the number big and the chart running down to the sheet. */
  field?: boolean;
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
    <div className={field ? "flex flex-col" : "glass-flat rounded-[18px] p-3.5"} data-testid="progress-chart">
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
              className={cn("flex min-w-0 items-center gap-1.5 text-left", field ? "mr-auto min-h-11 text-[17px] font-bold" : "min-h-10 flex-1 rounded-[12px] border border-white/10 bg-white/[0.04] px-3 py-1.5 font-semibold")}
            >
              <span className={cn("line-clamp-2 min-w-0 leading-snug", !field && "flex-1")}>{exercise.name}</span>
              <ChevronDown size={field ? 19 : 16} strokeWidth={field ? 2.6 : 2} className="shrink-0 text-fg-3" aria-hidden />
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

      <div className={cn("mt-3", field && "[order:2]")} aria-busy={loading || undefined}>
        {!sets ? (
          <p className="py-10 text-center text-sm text-fg-3">{failed ? "Couldn't load this exercise. Try again." : "Loading…"}</p>
        ) : points.length >= 2 ? (
          <Chart points={points} fmt={fmt} field={field} />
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

      <div className={cn("glide flex gap-1", field ? "-mx-1 mt-1 [order:1]" : "mt-2 justify-end")} role="group" aria-label="Range">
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
function Chart({ points, fmt, field }: { points: Point[]; fmt: (v: number) => string; field: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  // A little headroom so the line never sits on the frame.
  const pad = (hi - lo || Math.max(hi, 1)) * 0.12;
  // On the icy header the area runs on below the line, down to the sheet.
  const min = lo - (field ? pad * 7 : pad);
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

  const [amount, ...rest] = fmt(shown.value).split(" ");
  const since = change === 0 ? "No change" : `${change > 0 ? "+" : "−"}${formatNumber(Math.abs(Math.round(change * 10) / 10))}${pct ? ` (${change > 0 ? "+" : "−"}${Math.abs(pct)}%)` : ""}`;

  return (
    <figure>
      {field ? (
        <div>
          <p className="display whitespace-nowrap" style={{ fontSize: amount.length <= 3 ? "clamp(60px, 21vw, 84px)" : amount.length <= 5 ? "clamp(46px, 16vw, 64px)" : "clamp(36px, 12vw, 48px)" }}>
            {amount}
            {rest.length ? <span className="ml-2 text-[26px] tracking-normal">{rest.join(" ")}</span> : null}
          </p>
          <p className="mt-2 text-[15px] font-medium text-fg-2">
            {active === null ? null : `${shortDay(shown.date)} · `}
            {active === 0 ? "First in this range" : <><span className={change > 0 ? "text-success" : change < 0 ? "text-danger" : undefined}>{since}</span> since {shortDay(first.date)}</>}
          </p>
        </div>
      ) : (
      <div className="flex items-end justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <p className="num text-[28px] leading-none text-accent">{fmt(shown.value)}</p>
          <p className="mt-1 text-[12px] text-fg-3">{active === null ? `Latest · ${shortDay(shown.date)}` : shortDay(shown.date)}</p>
        </div>
        {active === 0 ? null : (
          <span className={cn("rounded-full px-2 py-0.5 text-[12px] font-semibold tabular", change > 0 ? "bg-success/10 text-success" : change < 0 ? "bg-danger/10 text-danger" : "bg-white/[0.06] text-fg-3")}>
            {since} since {shortDay(first.date)}
          </span>
        )}
      </div>
      )}

      <div
        className={cn("relative touch-pan-y select-none", field ? "-ml-4 mr-3 mt-5 h-[210px]" : "ml-10 mr-1.5 mt-3 h-[168px]")}
        onPointerDown={pick}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons ? pick(e) : undefined)}
        onPointerLeave={() => setActive(null)}
        onPointerUp={(e) => (e.pointerType === "mouse" ? undefined : setActive(null))}
        role="img"
        aria-label={`From ${fmt(first.value)} on ${shortDay(first.date)} to ${fmt(points[lastI].value)} on ${shortDay(points[lastI].date)}; best ${fmt(hi)} on ${shortDay(points[bestI].date)}`}
      >
        {field ? null : ticks.map((v) => (
          <div key={v} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-white/[0.08]" style={{ top: `${fy(v) * 100}%` }}>
            <span className="absolute right-full mr-2 -translate-y-1/2 whitespace-nowrap text-[11px] text-fg-3 tabular">{fmt(v).split(" ")[0]}</span>
          </div>
        ))}
        {field ? (
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 -right-7"
            // The fill carries on past the last day to the edge (28px); the line stops at the day itself.
            style={{ background: "var(--field-area)", clipPath: `polygon(0 100%, ${points.map((p) => `calc((100% - 28px) * ${fx(p.date).toFixed(4)}) ${(fy(p.value) * 100).toFixed(2)}%`).join(", ")}, 100% ${(fy(points[lastI].value) * 100).toFixed(2)}%, 100% 100%)` }}
          />
        ) : null}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="progress-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--color-accent)" stopOpacity={0.22} />
              <stop offset="1" stopColor="var(--color-accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          {field ? null : <polygon points={`${fx(first.date) * W},${H} ${line} ${fx(points[lastI].date) * W},${H}`} fill="url(#progress-fill)" />}
          <polyline points={line} fill="none" stroke="var(--color-accent)" strokeWidth={field ? 4 : 2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {!field && points.length <= 40 ? points.map((p, i) => (i === bestI || i === lastI ? null : <span key={p.date}>{dot(i, "size-[5px] bg-accent/60")}</span>)) : null}
        {bestI !== lastI ? dot(bestI, "size-[11px] border-2 border-accent bg-[var(--color-bg)]") : null}
        {dot(lastI, field ? "size-[18px] border-4 border-accent bg-[#fff]" : "size-[11px] bg-accent ring-4 ring-accent/20")}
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
      <figcaption className={cn("flex justify-between text-[12px] tabular", field ? "relative -mt-12 mr-3 pr-2 font-semibold text-fg" : "ml-10 mr-1.5 mt-1.5 text-fg-3")}>
        <span>{shortDay(first.date)}</span>
        <span>{shortDay(points[lastI].date)}</span>
      </figcaption>

      <dl className={cn("grid grid-cols-3 text-center", field ? "sr-only" : "mt-3 divide-x divide-white/[0.08] rounded-[14px] bg-accent/[0.07] py-2.5")}>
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
