import { communityEnabled } from "@/lib/community/flag";
import { WelcomeName } from "@/components/welcome-name";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Dumbbell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCatalog, requireProfile, rpc } from "@/lib/data";
import { dayKey, shortDay } from "@/lib/dates";
import { METRIC_LABEL, PSET_COLUMNS, improvements, overview, shiftDate, type Improvement, type PSet } from "@/lib/progress";
import { createClient } from "@/lib/supabase/server";
import { getTimeZone } from "@/lib/timezone";
import { formatSet } from "@/lib/training";
import type { Exercise, WeightUnit } from "@/lib/types";
import { MuscleVolume } from "@/components/training/muscle-volume";
import { WeeklyTrend, weekStreak } from "@/components/training/progress-panels";
import { ConsistencyCalendar } from "@/components/training/consistency-calendar";
import { formatSets, lastWeekSoFar, recentWeeks } from "@/lib/muscle-volume";
import { nextDayIndex } from "@/lib/training";
import { NextWorkout, type NextUp } from "./next-workout";
import { ActivityBox } from "./activity-box";
import type { FeedItem } from "@/lib/types";
import { ProgressChart } from "./progress-chart";

export const metadata: Metadata = { title: "Home" };

/**
 * Home (the Progress page; the tab says Home): a short welcome, the last day's activity from you,
 * your friends and groups, then am I progressing? Built only from your saved training sets and
 * completed sessions (drafts never count). One round trip; the chart loads
 * other exercises on its own.
 */
export default async function ProgressPage() {
  const [profile, supabase, catalog, tz] = await Promise.all([requireProfile(), createClient(), getCatalog(), getTimeZone()]);
  const unit = profile.preferred_unit;
  const today = dayKey(new Date().toISOString(), tz);
  const since = shiftDate(today, -29); // last 30 days, today included

  const [{ data: setRows }, { data: sessionRows }, feed, { data: activeSession }, { data: split }, { data: lastSet }] = await Promise.all([
    supabase.from("training_sets").select(PSET_COLUMNS).eq("user_id", profile.id).neq("set_type", "warmup").order("local_date", { ascending: false }).limit(5000),
    supabase
      .from("training_sessions")
      .select("id, day_id, day_name, local_date, result")
      .eq("user_id", profile.id)
      .eq("status", "completed")
      .order("ended_at", { ascending: false })
      .limit(60),
    rpc<FeedItem[]>(supabase, "get_feed", { p_limit: 20 }).catch(() => [] as FeedItem[]),
    supabase.from("training_sessions").select("day_name").eq("user_id", profile.id).eq("status", "active").maybeSingle(),
    supabase
      .from("training_splits")
      .select("training_days(id, name, position, training_day_exercises(id))")
      .eq("user_id", profile.id)
      .eq("is_active", true)
      .maybeSingle(),
    supabase.from("training_sets").select("day_id").eq("user_id", profile.id).not("day_id", "is", null).order("performed_at", { ascending: false }).limit(1),
  ]);
  const name = (profile.display_name || profile.username).split(" ")[0];

  // What's next, the same way Training picks it: a session in progress wins; otherwise the day after the last one you trained.
  const days = ((split?.training_days ?? []) as { id: string; name: string; position: number; training_day_exercises: { id: string }[] }[]).sort((a, b) => a.position - b.position);
  const dayIds = days.map((d) => d.id);
  const inSplit = (id: unknown): id is string => typeof id === "string" && dayIds.includes(id);
  const lastDay = (sessionRows ?? []).map((r) => r.day_id).find(inSplit) ?? (inSplit(lastSet?.[0]?.day_id) ? (lastSet?.[0]?.day_id as string) : null);
  const doneToday = (sessionRows ?? []).find((r) => r.local_date === today);
  const nextDay = days.length ? days[nextDayIndex(dayIds, lastDay)] : null;
  const next: NextUp = activeSession
    ? { kind: "active", name: activeSession.day_name as string }
    : nextDay
      ? { kind: "next", name: nextDay.name, exercises: nextDay.training_day_exercises.length, dayId: nextDay.id, doneToday: (doneToday?.day_name as string | undefined) ?? null }
      : { kind: "none" };

  const community = communityEnabled();
  const upNext = (
    <>
      <NextWorkout next={next} />
      <ActivityBox items={feed} unit={unit} meId={profile.id} since={new Date().getTime() - 864e5} />
    </>
  );
  const welcome = (
    <>
      <WelcomeName name={name} />
      {upNext}
    </>
  );
  const sets = (setRows ?? []) as PSet[];
  const sessions = (sessionRows ?? []).map((s) => {
    const r = (s.result ?? {}) as { sets?: number; prs?: unknown[] };
    return { id: s.id as string, name: s.day_name as string, local_date: s.local_date as string, sets: r.sets ?? 0, prs: r.prs?.length ?? 0 };
  });
  const byId = new Map(catalog.map((e) => [e.id, e]));

  if (!sets.length && !sessions.length) {
    const start = (
        <section className="glass-flat mt-4 rounded-[20px] p-5 flat:border-0 flat:px-0 flat:pt-2">
          <h2 className="text-lg font-semibold">Your progress starts with your first workout.</h2>
          <p className="mt-1.5 text-[15px] text-fg-2">
            Log your sets in Training. Your workouts, training days, personal records and a chart for every exercise will show up here.
          </p>
          <Button asChild className="mt-4">
            <Link href="/training">
              <Dumbbell size={16} aria-hidden /> Start training
            </Link>
          </Button>
        </section>
    );
    return community ? (
      <>
        <div className="field pt-3">
          <h1 className="display break-words text-[clamp(38px,12vw,50px)]">Welcome, {name}</h1>
        </div>
        <div className="sheet">
          {upNext}
          {start}
        </div>
      </>
    ) : (
      <>
        {welcome}
        {start}
      </>
    );
  }

  const o = overview(sets, sessions, since);
  const wins = improvements(sets, new Map(catalog.map((e) => [e.id, e.ranking_method])), today);
  // Exercises you've logged, most recently trained first (the chart's default is the first).
  const logged: Exercise[] = [];
  for (const s of sets) {
    const e = byId.get(s.exercise_id);
    if (e && !logged.includes(e)) logged.push(e);
  }
  const first = logged[0];
  const weeks = recentWeeks(sets, byId, today, 8);
  const trainedDays = new Set([...sets.map((s) => s.local_date), ...sessions.map((s) => s.local_date)]);
  const initial = first ? sets.filter((s) => s.exercise_id === first.id).reverse() : [];

  const overviewSection = (
    <>
      {/* A. Overview */}
      <h2 className="mt-7 flex items-baseline justify-between px-1 text-[17px] font-semibold flat:px-0">
        <span className="comm:hidden">Your progress</span> <span className="text-[13px] font-normal text-fg-3 comm:text-[17px] comm:font-semibold comm:text-fg">Last 30 days</span>
      </h2>
      <dl className="mt-2 grid grid-cols-4 gap-2 px-1 flat:-mx-4 flat:mt-3 flat:gap-0 flat:border-y flat:border-line flat:px-2 flat:py-4" aria-label="Last 30 days">
        {(
          [
            ["Workouts", o.workouts, "Completed sessions"],
            ["Sets", o.sets, "Sets logged; a left + right pair is one set"],
            ["Training days", o.days, "Days with any set logged, in a session or not"],
            ["PRs", o.prs, "Personal records set in completed sessions"],
          ] as const
        ).map(([label, n, hint]) => (
          <div key={label} title={hint} className="flex flex-col flat:flex-col-reverse flat:items-center">
            <dt className="mb-1 flat:mb-0 flat:mt-1.5 text-[12px] leading-tight text-fg-3">{label}</dt>
            <dd className="num text-[26px] font-semibold leading-none tracking-[-0.02em]">{formatSets(n)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 px-1 text-[12px] text-fg-3 comm:hidden">Workouts and PRs count finished sessions. A left + right pair is one set.</p>
    </>
  );
  const trend = <WeeklyTrend weeks={weeks} />;
  const volume = <MuscleVolume weeks={weeks} soFar={lastWeekSoFar(sets, byId, today)} />;
  const calendar = <ConsistencyCalendar days={[...trainedDays]} today={today} streak={weekStreak(trainedDays, today)} />;
  const more = (
    <>
      {/* C. Recent improvements */}
      <section className="mt-6" aria-labelledby="improvements-heading">
        <h2 id="improvements-heading" className="mb-2 px-1 text-[17px] font-semibold flat:px-0">
          Recent improvements
        </h2>
        {wins.length ? (
          <ul className="flush glass-flat divide-y divide-white/[0.06] overflow-hidden rounded-[18px]">
            {wins.map((w) => (
              <ImprovementRow key={`${w.exerciseId}-${w.side}`} w={w} exercise={byId.get(w.exerciseId)!} unit={unit} />
            ))}
          </ul>
        ) : (
          <p className="px-1 text-[14px] text-fg-2 flat:px-0">
            No clear improvements to show yet. They appear when you beat an earlier set like for like: more weight for the same reps, or more reps at the same
            weight, with the same RIR.
          </p>
        )}
      </section>

      {/* D. Workout history */}
      <section className="mt-6" aria-labelledby="history-heading">
        <div className="mb-2 flex items-center justify-between px-1 flat:px-0">
          <h2 id="history-heading" className="text-[17px] font-semibold">
            Recent workouts
          </h2>
          <span className="flex gap-3 text-[14px]">
            <Link href="/training/exercises" className="tap text-fg-2 hover:text-fg">
              Exercises
            </Link>
            <Link href="/training/sessions" className="tap text-fg-2 hover:text-fg">
              All sessions
            </Link>
          </span>
        </div>
        {sessions.length ? (
          <ul className="flush glass-flat divide-y divide-white/[0.06] overflow-hidden rounded-[18px]" aria-label="Recent workouts">
            {sessions.slice(0, 5).map((s) => (
              <li key={s.id}>
                <Link href={`/training/sessions/${s.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.03]">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.name}</span>
                    <span className="block text-[13px] text-fg-2">
                      {shortDay(s.local_date)} · {s.sets} {s.sets === 1 ? "set" : "sets"}
                      {s.prs ? ` · ${s.prs} ${s.prs === 1 ? "PR" : "PRs"}` : ""}
                    </span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-fg-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-1 text-[14px] text-fg-2 flat:px-0">
            No completed sessions yet. Your sets logged outside a session are in each exercise’s history.
          </p>
        )}
      </section>
    </>
  );

  // Community on: the chart is the top of the page; everything else is on the sheet below it.
  if (community)
    return (
      <>
        <div className={first ? "field field-chart" : "field pt-3"}>
          <h1 className={first ? "sr-only" : "display text-[clamp(44px,15vw,60px)]"}>Progress</h1>
          {first ? <ProgressChart field exercises={logged} initial={{ exerciseId: first.id, sets: initial }} unit={unit} today={today} /> : null}
        </div>
        <div className="sheet">
          {upNext}
          <div className="mt-7">{trend}</div>
          {overviewSection}
          <div className="mt-7 grid gap-7">
            {volume}
            {calendar}
          </div>
          {more}
        </div>
      </>
    );

  return (
    <>
      {welcome}
      {overviewSection}

      {/* Sets per muscle group lead (the number a lifter plans the next session from), then weekly sets, then consistency */}
      <div className="mt-7 grid gap-7">
        {volume}
        {trend}
        {calendar}
      </div>

      {/* B. Exercise progression */}
      {first ? (
        <section className="mt-6" aria-labelledby="progression-heading">
          <h2 id="progression-heading" className="mb-2 px-1 text-[17px] font-semibold flat:px-0">
            Exercise progression
          </h2>
          <ProgressChart exercises={logged} initial={{ exerciseId: first.id, sets: initial }} unit={unit} today={today} />
        </section>
      ) : null}

      {more}
    </>
  );
}

function ImprovementRow({ w, exercise, unit }: { w: Improvement; exercise: Exercise; unit: WeightUnit }) {
  const fmt = (s: PSet) => formatSet(s, exercise.ranking_method, unit, { withUnit: true, convention: exercise.weight_convention });
  const rir = w.now.rir != null ? ` @ RIR ${w.now.rir}` : "";
  const what =
    w.kind === "weight"
      ? "More weight, same reps"
      : w.kind === "reps"
        ? exercise.ranking_method === "max_reps"
          ? "More reps"
          : "More reps, same weight"
        : `${METRIC_LABEL.e1rm} up`;
  return (
    <li>
      <Link href={`/training/exercise/${exercise.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.03]">
        <span className="min-w-0 flex-1">
          <span className="block font-medium leading-snug">
            {exercise.name}
            {w.side ? <span className="font-normal text-fg-3"> · {w.side === "left" ? "Left" : "Right"}</span> : null}
          </span>
          <span className="block text-[13px] text-fg-2">
            <span className="text-success">{what}</span>: <span className="whitespace-nowrap font-semibold text-fg">{fmt(w.now)}{rir}</span>{" "}
            <span className="whitespace-nowrap text-fg-3">
              (was {fmt(w.before)}
              {w.before.rir != null ? ` @ RIR ${w.before.rir}` : ""}, {shortDay(w.before.local_date)})
            </span>
          </span>
        </span>
        <ChevronRight size={16} className="shrink-0 text-fg-3" aria-hidden />
      </Link>
    </li>
  );
}
