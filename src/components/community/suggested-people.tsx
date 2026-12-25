"use client";

import { useState } from "react";
import { PeopleList } from "./person-row";
import { SectionTitle } from "@/components/ui/misc";
import type { PersonCard } from "@/lib/community/people";

/**
 * Who to follow, or `empty` when there's nobody. Following someone refreshes the page's data without them in it, so
 * this keeps the list it opened with: following the only person there must not swap the list for `empty` mid-tap.
 */
export function SuggestedPeople({ people, empty = null, className }: { people: PersonCard[]; empty?: React.ReactNode; className?: string }) {
  const [shown] = useState(people);
  if (!shown.length) return empty;
  return (
    <section className={className}>
      <SectionTitle>Suggested</SectionTitle>
      <PeopleList people={shown} />
    </section>
  );
}
