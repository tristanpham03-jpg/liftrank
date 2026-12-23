import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState, PageHeader, SectionTitle } from "@/components/ui/misc";
import { photoUrl } from "@/lib/community/progress";
import { requireProfile, rpc } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { ReportReview, type OpenReport } from "./report-review";
import { GymReview, ModelReview, type PendingGym, type PendingModel } from "./review";

export const metadata: Metadata = { title: "Moderation", robots: { index: false } };

export default async function ModerationPage() {
  const profile = await requireProfile();
  if (!profile.is_moderator) notFound();
  const supabase = await createClient();
  const [queue, reports] = await Promise.all([
    rpc<{ gyms: PendingGym[]; models: PendingModel[] }>(supabase, "mod_pending"),
    rpc<OpenReport[]>(supabase, "mod_reports"),
  ]);

  // Photos on reported posts: readable by a moderator only while the report is open (post_photos policy).
  const postIds = reports.filter((r) => r.target_type === "post").map((r) => r.target_id);
  const photos = new Map<string, string[]>();
  if (postIds.length) {
    const { data } = await supabase.from("post_photos").select("post_id, path").in("post_id", postIds).order("position");
    for (const f of data ?? []) photos.set(f.post_id, [...(photos.get(f.post_id) ?? []), `/community/photo/${f.path}`]);
  }

  const progressIds = reports.filter((r) => r.target_type === "progress_photo").map((r) => r.target_id);
  if (progressIds.length) {
    const { data } = await supabase.from("progress_photos").select("id, path").in("id", progressIds);
    for (const f of data ?? []) photos.set(f.id, [photoUrl(f.path)]);
  }

  return (
    <>
      <PageHeader back="/settings" title="Moderation" />

      <section className="mb-10">
        <SectionTitle>Reports ({reports.length})</SectionTitle>
        <p className="-mt-1 mb-3 px-1 text-sm text-fg-3">
          Remove content that breaks the rules, or dismiss. To suspend an account, ban it in the Supabase dashboard (Authentication → Users).
        </p>
        {reports.length ? (
          <ul className="space-y-3">
            {reports.map((r) => (
              <li key={`${r.target_type}:${r.target_id}`}>
                <ReportReview report={r} photos={photos.get(r.target_id)} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No open reports." />
        )}
      </section>

      <section className="mb-10">
        <SectionTitle>Gyms ({queue.gyms.length})</SectionTitle>
        {queue.gyms.length ? (
          <ul className="space-y-3">
            {queue.gyms.map((g) => (
              <li key={g.id}>
                <GymReview gym={g} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No gyms waiting." />
        )}
      </section>

      <section>
        <SectionTitle>Machine models ({queue.models.length})</SectionTitle>
        {queue.models.length ? (
          <ul className="glass divide-y divide-white/[0.06] overflow-hidden rounded-[var(--radius-panel)]">
            {queue.models.map((m) => (
              <li key={m.id}>
                <ModelReview model={m} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No machine models waiting." />
        )}
      </section>
    </>
  );
}
