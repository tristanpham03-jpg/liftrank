"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { searchGyms } from "@/app/gym-actions";
import { gymPlace } from "@/components/gyms/gym-picker";
import { Input } from "@/components/ui/form";
import type { Gym } from "@/lib/types";

/** Which gym you're looking around. Looking somewhere else (a trip, a move) doesn't change your own gym. */
export function GymSwitch({ gym }: { gym: Gym | null }) {
  const [open, setOpen] = useState(!gym);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ for: string; gyms: Gym[] } | null>(null);
  const seq = useRef(0);
  const query = q.trim();
  useEffect(() => {
    const n = ++seq.current;
    if (query.length < 2) return;
    const t = setTimeout(async () => {
      const r = await searchGyms(query).catch(() => null);
      if (n === seq.current) setFound({ for: query, gyms: r?.ok ? r.data.filter((g) => g.status === "approved") : [] });
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  return (
    <div className="mb-4">
      {gym ? (
        <div className="flex items-center gap-2 px-1">
          <MapPin size={17} className="shrink-0 text-fg-3" aria-hidden />
          <p className="min-w-0 flex-1 truncate text-[15px] font-medium">
            {gym.name}, {gym.city}
          </p>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 shrink-0 px-1 text-sm font-semibold text-accent">
            {open ? "Cancel" : "Look elsewhere"}
          </button>
        </div>
      ) : null}
      {open ? (
        <>
          <div className="relative mt-1">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-3" aria-hidden />
            <Input type="search" aria-label="Search gyms" placeholder="Gym or city" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" className="pl-10" />
          </div>
          {query.length >= 2 && found ? (
            <ul className="glass mt-2 divide-y divide-white/[0.06] overflow-hidden rounded-[var(--radius-panel)]" aria-live="polite">
              {found.gyms.map((g) => (
                <li key={g.id}>
                  <Link href={`/community/near?gym=${g.id}`} className="block px-4 py-3">
                    <span className="block truncate font-medium">{g.name}</span>
                    <span className="block truncate text-sm text-fg-2">{gymPlace(g)}</span>
                  </Link>
                </li>
              ))}
              {found.gyms.length ? null : <li className="px-4 py-3 text-fg-2">No gyms match “{found.for}”.</li>}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
