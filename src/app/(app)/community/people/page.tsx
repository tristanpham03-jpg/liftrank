import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageBar } from "@/components/community/post-card";
import { PeopleList } from "@/components/community/person-row";
import { BackButton } from "@/components/nav/back-button";
import { EmptyState, SectionTitle } from "@/components/ui/misc";
import { communityEnabled } from "@/lib/community/flag";
import type { PersonCard } from "@/lib/community/people";
import { requireProfile, rpc } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { PeopleSearch } from "./search";

export const metadata: Metadata = { title: "Find people" };

export default async function PeoplePage() {
  if (!communityEnabled()) notFound();
  await requireProfile();
  const suggested = await rpc<PersonCard[]>(await createClient(), "suggested_people", { p_limit: 20 });
  return (
    <>
      <PageBar title="Find people" back={<BackButton fallback="/community" />} />
      <PeopleSearch>
        {suggested.length ? (
          <section>
            <SectionTitle>Suggested</SectionTitle>
            <PeopleList people={suggested} />
          </section>
        ) : (
          <EmptyState title="No suggestions right now" body="Search for someone by name or username." />
        )}
      </PeopleSearch>
    </>
  );
}
