import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, MapPin } from "lucide-react";
import { PageBar } from "@/components/community/post-card";
import { SuggestedPeople } from "@/components/community/suggested-people";
import { BackButton } from "@/components/nav/back-button";
import { EmptyState } from "@/components/ui/misc";
import { communityEnabled } from "@/lib/community/flag";
import type { PersonCard } from "@/lib/community/people";
import { requireProfile, rpc } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { InviteFriends } from "../../friends/invite-friends";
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
        <Link href="/community/near" className="glass mb-6 flex min-h-14 items-center gap-3 rounded-[var(--radius-panel)] px-4">
          <MapPin size={20} className="shrink-0 text-accent" aria-hidden />
          <span className="flex-1 font-semibold">SBL near me</span>
          <ChevronRight size={18} className="shrink-0 text-fg-3" aria-hidden />
        </Link>
        <SuggestedPeople
          people={suggested}
          empty={
            <>
              <EmptyState title="No suggestions right now" body="Search for someone by name or username, or invite people you train with." />
              <div className="mt-4">
                <InviteFriends />
              </div>
            </>
          }
        />
      </PeopleSearch>
    </>
  );
}
