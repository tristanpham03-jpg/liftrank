import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { FixturesBanner, PageBar } from "@/components/community/post-card";
import { BackButton } from "@/components/nav/back-button";
import { communitySource } from "@/lib/community/source";
import { getMyProfile } from "@/lib/data";
import { Composer } from "./composer";

export const metadata: Metadata = { title: "New post" };

export default async function NewPostPage() {
  const [source, me] = await Promise.all([communitySource(), getMyProfile()]);
  return (
    <>
      <PageBar title="New post" back={<BackButton fallback="/community" label="Cancel" />} />
      {source.kind === "fixtures" ? <FixturesBanner /> : null}
      <Composer clientId={randomUUID()} userId={me!.id} canAddPhotos={source.kind === "database"} />
    </>
  );
}
