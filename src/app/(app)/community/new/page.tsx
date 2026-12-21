import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { FixturesBanner } from "@/components/community/post-card";
import { PageHeader } from "@/components/ui/misc";
import { communitySource } from "@/lib/community/source";
import { Composer } from "./composer";

export const metadata: Metadata = { title: "New post" };

export default async function NewPostPage() {
  const source = await communitySource();
  return (
    <>
      <PageHeader title="New post" back="/community" />
      {source.kind === "fixtures" ? <FixturesBanner /> : null}
      <Composer clientId={randomUUID()} />
    </>
  );
}
