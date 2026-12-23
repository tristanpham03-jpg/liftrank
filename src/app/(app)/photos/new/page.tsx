import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageBar } from "@/components/community/post-card";
import { BackButton } from "@/components/nav/back-button";
import { communityEnabled } from "@/lib/community/flag";
import { POSES } from "@/lib/community/progress";
import { requireProfile } from "@/lib/data";
import { AddPhoto } from "./add-photo";

export const metadata: Metadata = { title: "Add photo" };

export default async function AddPhotoPage({ searchParams }: { searchParams: Promise<{ pose?: string }> }) {
  if (!communityEnabled()) notFound();
  const me = await requireProfile();
  const { pose } = await searchParams;
  return (
    <>
      <PageBar title="Add photo" back={<BackButton fallback={`/u/${me.username}`} label="Cancel" />} />
      <AddPhoto userId={me.id} pose={POSES.find((p) => p.value === pose)?.value ?? "front"} done={`/u/${me.username}?tab=photos`} />
    </>
  );
}
