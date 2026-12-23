"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { PeopleList } from "@/components/community/person-row";
import { Input } from "@/components/ui/form";
import type { PersonCard } from "@/lib/community/people";
import { findPeople } from "./actions";

/** Search, with `children` (suggestions) underneath until you type. */
export function PeopleSearch({ children }: { children: React.ReactNode }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ for: string; people: PersonCard[]; error?: string } | null>(null);
  const seq = useRef(0);
  const query = q.trim();

  useEffect(() => {
    const n = ++seq.current;
    if (query.length < 2) return;
    const t = setTimeout(async () => {
      const r = await findPeople(query).catch(() => ({ ok: false as const, error: "Couldn’t search. Check your connection." }));
      if (n !== seq.current) return;
      setFound(r.ok ? { for: query, people: r.data } : { for: query, people: [], error: r.error });
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  return (
    <>
      <div className="relative mb-6">
        <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-3" aria-hidden />
        <Input type="search" aria-label="Search people" placeholder="Name or username" value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" maxLength={40} className="pl-10" />
      </div>
      {query.length < 2 ? (
        children
      ) : (
        <div aria-live="polite">
          {!found ? (
            <p className="px-1 text-fg-2">Searching…</p>
          ) : found.error ? (
            <p className="px-1 text-danger">{found.error}</p>
          ) : found.people.length ? (
            <PeopleList key={found.for} people={found.people} />
          ) : (
            <p className="px-1 text-fg-2">No one found for “{found.for}”.</p>
          )}
        </div>
      )}
    </>
  );
}
