import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { VideoLibrary } from "@/components/recordings/video-library";
import { PageHeader } from "@/components/ui/misc";
import { listLibrary } from "./actions";
import { recordingsEnabled } from "@/lib/recordings/r2";

export const metadata: Metadata = { title: "Video library" };

/** Every recording you've made, by workout. Reached from your profile, Settings and a workout's page; not in the tab bar. */
export default async function VideoLibraryPage() {
  if (!recordingsEnabled()) notFound();
  const res = await listLibrary();
  return (
    <>
      <PageHeader back="/profile" title="Video library" />
      {res.ok ? (
        <VideoLibrary initial={res.data} />
      ) : (
        <p className="text-sm text-danger" role="alert">
          {res.error}
        </p>
      )}
    </>
  );
}
