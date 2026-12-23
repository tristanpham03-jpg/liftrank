import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageBar, Sheet } from "@/components/community/post-card";
import { BackButton } from "@/components/nav/back-button";
import { ReportButton } from "@/components/report-button";
import { communityEnabled } from "@/lib/community/flag";
import { PHOTO_COLUMNS, photoUrl, poseLabel, type ProgressPhoto } from "@/lib/community/progress";
import { requireProfile, rpc } from "@/lib/data";
import { shortDay } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import type { PublicProfile } from "@/lib/types";
import { EditPhoto } from "./edit-photo";

export const metadata: Metadata = { title: "Photo" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PhotoPage({ params }: { params: Promise<{ username: string; id: string }> }) {
  const { username, id } = await params;
  if (!communityEnabled() || !UUID.test(id)) notFound();
  const me = await requireProfile();
  const supabase = await createClient();
  const [profile, { data }] = await Promise.all([
    rpc<PublicProfile | null>(supabase, "get_profile", { p_username: decodeURIComponent(username) }),
    supabase.from("progress_photos").select(PHOTO_COLUMNS).eq("id", id).maybeSingle(),
  ]);
  const photo = data as ProgressPhoto | null;
  if (!photo || !profile || photo.user_id !== profile.id) notFound();
  const mine = photo.user_id === me.id;
  const back = `/u/${profile.username}?tab=photos`;

  return (
    <>
      <PageBar title={shortDay(photo.taken_on)} back={<BackButton fallback={back} />} />
      <Sheet>
        <div className="bg-fg/[0.05]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoUrl(photo.path)}
            alt={`${poseLabel(photo.pose)} photo of ${profile.display_name || profile.username}, ${shortDay(photo.taken_on)}`}
            width={photo.width}
            height={photo.height}
            draggable={false}
            className="mx-auto h-auto max-h-[68dvh] w-auto max-w-full object-contain"
          />
        </div>
        {mine ? (
          <EditPhoto id={photo.id} saved={{ pose: photo.pose, takenOn: photo.taken_on, audience: photo.audience }} back={back} />
        ) : (
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <p className="text-[15px] font-semibold">
              {profile.display_name || profile.username} <span className="font-normal text-fg-2">{poseLabel(photo.pose)}</span>
            </p>
            <ReportButton targetType="progress_photo" targetId={photo.id} what="photo" />
          </div>
        )}
      </Sheet>
    </>
  );
}
