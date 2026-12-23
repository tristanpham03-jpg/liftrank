import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { EmptySheet, PageBar, Sheet } from "@/components/community/post-card";
import { BackButton } from "@/components/nav/back-button";
import { Button } from "@/components/ui/button";
import { communityEnabled } from "@/lib/community/flag";
import { PHOTO_COLUMNS, POSES, pickPair, poseLabel, trainingBetween, windowsFor, type Change, type Pose, type ProgressPhoto, type Training, type Window } from "@/lib/community/progress";
import { getCatalog, requireProfile } from "@/lib/data";
import { formatSets } from "@/lib/muscle-volume";
import { PSET_COLUMNS, type PSet } from "@/lib/progress";
import { createClient, type ServerSupabase } from "@/lib/supabase/server";
import { Compare } from "./compare";

export const metadata: Metadata = { title: "Compare" };

/** Yours only: two of your photos, and how your training changed between them. */
export default async function ComparePage({ searchParams }: { searchParams: Promise<{ pose?: string; a?: string; b?: string }> }) {
  if (!communityEnabled()) notFound();
  const me = await requireProfile();
  const q = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("progress_photos")
    .select(PHOTO_COLUMNS)
    .eq("user_id", me.id)
    .order("taken_on")
    .order("created_at")
    .limit(500);
  if (error) throw new Error(error.message);
  const photos = (data ?? []) as ProgressPhoto[];
  const count = (p: Pose) => photos.filter((x) => x.pose === p).length;
  // The pose asked for, else the first one with something to compare.
  const pose = POSES.find((p) => p.value === q.pose)?.value ?? POSES.find((p) => count(p.value) >= 2)?.value ?? "front";
  const pair = pickPair(photos, pose, q.a, q.b);

  return (
    <>
      <PageBar title="Compare" back={<BackButton fallback={`/u/${me.username}`} />} />
      <Compare key={pose} pose={pose} photos={photos.filter((p) => p.pose === pose)} pair={pair ? [pair[0].id, pair[1].id] : null}>
        {pair ? (
          <TrainingChange training={await training(supabase, me.id, me.preferred_unit, pair)} unit={me.preferred_unit} />
        ) : (
          <EmptySheet
            title={`Add ${count(pose) ? "another" : "two"} ${poseLabel(pose).toLowerCase()} ${count(pose) ? "photo" : "photos"} to compare`}
            body="Old photos count too: set the date each one was taken."
            action={
              <Button asChild>
                <Link href={`/photos/new?pose=${pose}`}>Add photo</Link>
              </Button>
            }
          />
        )}
      </Compare>
    </>
  );
}

/** Only the sets in the two windows: all of someone's history could be cut short, and the older window would go first. */
async function training(db: ServerSupabase, userId: string, unit: "lb" | "kg", [a, b]: [ProgressPhoto, ProgressPhoto]): Promise<Training> {
  const PAGE = 1000;
  const { data: first } = await db.from("training_sets").select("local_date").eq("user_id", userId).neq("set_type", "warmup").order("local_date").limit(1).maybeSingle();
  const firstDay = (first?.local_date as string | undefined) ?? null;
  const w = windowsFor(a.taken_on, b.taken_on, firstDay);
  const inWindow = async ({ from, to }: Window) => {
    const rows: PSet[] = [];
    for (let at = 0; ; at += PAGE) {
      const { data, error } = await db
        .from("training_sets")
        .select(PSET_COLUMNS)
        .eq("user_id", userId)
        .neq("set_type", "warmup")
        .gte("local_date", from)
        .lte("local_date", to)
        .order("id")
        .range(at, at + PAGE - 1);
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as unknown as PSet[]));
      if ((data ?? []).length < PAGE) return rows;
    }
  };
  const [before, after, catalog] = await Promise.all([inWindow(w.before), inWindow(w.after), getCatalog()]);
  // Overlapping windows return the same set twice; trainingBetween doesn't compare those anyway.
  return trainingBetween([...before, ...after], new Map(catalog.map((e) => [e.id, e])), unit, a.taken_on, b.taken_on, firstDay);
}

const WHY: Record<Exclude<Training, { ok: true }>["why"], string> = {
  close: "These photos are too close together to compare training. Pick two further apart.",
  early: "You started logging workouts well after the first photo was taken.",
  none: "There are no logged workouts in the four weeks before one of these photos.",
};

function TrainingChange({ training: t, unit }: { training: Training; unit: string }) {
  if (!t.ok || (!t.strength.length && !t.volume.length)) {
    return <p className="px-6 pt-2 text-center text-[15px] text-fg-2">{t.ok ? "You logged different exercises around each photo, so there’s nothing to compare." : WHY[t.why]}</p>;
  }
  return (
    <div className="space-y-3" data-testid="training-change">
      {t.strength.length ? <Changes title="Est. 1RM" rows={t.strength} unit={unit} format={String} /> : null}
      {t.volume.length ? <Changes title="Sets a week" rows={t.volume} format={formatSets} /> : null}
      <p className="px-4 text-[13px] text-fg-2">{t.started ? "From your first four weeks of logging, and the four weeks before the later photo." : "From the workouts you logged in the four weeks before each photo."} Only you can see this page.</p>
    </div>
  );
}

function Changes({ title, rows, unit, format }: { title: string; rows: Change[]; unit?: string; format: (n: number) => string }) {
  return (
    <Sheet className="px-4 pb-2 pt-4">
      <h2 className="text-[17px] font-bold tracking-[-0.01em]">{title}</h2>
      <dl className="mt-1">
        {rows.map((r) => (
          <div key={r.key} className="flex min-h-11 items-center justify-between gap-4">
            <dt className="min-w-0 text-[15px] leading-snug text-fg-2">{r.label}</dt>
            <dd className="flex shrink-0 items-center gap-2 tabular">
              <span className="text-[15px] text-fg-2">{format(r.before)}</span>
              <ArrowRight size={15} className="text-accent" aria-label="to" />
              <span className="text-[18px] font-bold leading-none">
                {format(r.after)}
                {unit ? <span className="ml-1 text-[13px] font-medium text-fg-2">{unit}</span> : null}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}
