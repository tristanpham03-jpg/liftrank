"use client";

import { useConfirm } from "@/components/ui/confirm";
import { useEffect, useState, useTransition } from "react";
import { ExternalLink } from "lucide-react";
import { mergeGym, modSimilarGyms, reviewGym, reviewModel } from "@/app/gym-actions";
import { gymPlace } from "@/components/gyms/gym-picker";
import { Button } from "@/components/ui/button";
import { FormMessage, Hint, Input, Label } from "@/components/ui/form";
import type { Gym } from "@/lib/types";
import { APP_TIMEZONE, formatDate } from "@/lib/dates";

export type PendingGym = Gym & { submitted_by: string | null; created_at: string };
export type PendingModel = { id: string; name: string; manufacturer: string; equipment_type: string; submitted_by: string | null; created_at: string };

/** "34.0522, -118.2437" (as copied from a map) → numbers. */
export function parseCoordinates(text: string): { lat: number; lng: number } | null {
  const m = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function when(iso: string) {
  return formatDate(iso, APP_TIMEZONE, { month: "short", day: "numeric" });
}

export function GymReview({ gym }: { gym: PendingGym }) {
  const [coords, setCoords] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"approved" | "rejected" | "merged" | null>(null);
  const [pending, start] = useTransition();
  const [dialog, ask] = useConfirm();
  // Possible duplicates: the same gym under another spelling. Merging puts everyone on one board.
  const [similar, setSimilar] = useState<(Gym & { members: number })[]>([]);
  useEffect(() => {
    let live = true;
    void modSimilarGyms(gym.id).then((res) => live && res.ok && setSimilar(res.data));
    return () => {
      live = false;
    };
  }, [gym.id]);

  async function merge(into: Gym) {
    if (!(await ask({ title: `Merge ${gym.name} into ${into.name}?`, body: `Everyone using ${gym.name} moves to ${into.name}, with their lifts.`, confirm: "Merge" }))) return;
    setError(null);
    start(async () => {
      const res = await mergeGym(gym.id, into.id);
      if (!res.ok) return setError(res.error);
      setDone("merged");
    });
  }

  const query = [gym.name, gym.address, gym.city, gym.region, gym.country].filter(Boolean).join(", ");

  async function decide(approve: boolean) {
    setError(null);
    const c = approve ? parseCoordinates(coords) : null;
    if (approve && !c) return setError("Paste the gym’s coordinates as latitude, longitude, for example 37.8716, -122.2727.");
    if (!approve && !(await ask({ title: `Reject ${gym.name}?`, body: "Anyone using it as their gym will have it removed.", confirm: "Reject", danger: true }))) return;
    start(async () => {
      const res = await reviewGym(gym.id, approve, c?.lat ?? null, c?.lng ?? null);
      if (!res.ok) return setError(res.error);
      setDone(approve ? "approved" : "rejected");
    });
  }

  if (done) {
    return (
      <div className="glass-flat rounded-[18px] px-4 py-3 text-sm text-fg-2">
        {gym.name}: {done}.
      </div>
    );
  }

  return (
    <div className="glass space-y-4 rounded-[var(--radius-panel)] p-4">
      {dialog}
      <div>
        <p className="font-medium">{gym.name}</p>
        <p className="text-sm text-fg-2">{[gym.address, gymPlace(gym)].filter(Boolean).join(", ")}</p>
        <p className="mt-1 text-xs text-fg-3">
          Added by {gym.submitted_by ? `@${gym.submitted_by}` : "a deleted account"} on {when(gym.created_at)}
        </p>
      </div>
      <a
        href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(query)}`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 text-sm text-fg-2 underline decoration-white/30 underline-offset-4 hover:text-fg"
      >
        Look it up on OpenStreetMap
        <ExternalLink size={14} aria-hidden />
      </a>
      <div>
        <Label htmlFor={`coords-${gym.id}`}>Coordinates</Label>
        <Input
          id={`coords-${gym.id}`}
          inputMode="decimal"
          placeholder="37.8716, -122.2727"
          value={coords}
          onChange={(e) => setCoords(e.target.value)}
          autoComplete="off"
        />
        <Hint>Needed for nearby boards. Copy them from the map once you’ve confirmed the gym exists at this address.</Hint>
      </div>
      {similar.length ? (
        <div className="rounded-[14px] border border-warning/30 bg-warning/[0.06] p-3" data-testid="gym-duplicates">
          <p className="text-sm font-medium text-fg">Might be the same gym as</p>
          <ul className="mt-2 space-y-2">
            {similar.map((g) => (
              <li key={g.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block truncate font-medium">{g.name}</span>
                  <span className="block truncate text-fg-3">
                    {gymPlace(g)} · {g.status === "approved" ? "approved" : "pending"} · {g.members} {g.members === 1 ? "member" : "members"}
                  </span>
                </span>
                {g.status === "approved" ? (
                  <Button size="sm" variant="secondary" onClick={() => void merge(g)} disabled={pending}>
                    Merge into
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <FormMessage>{error}</FormMessage>
      <div className="flex gap-2">
        <Button onClick={() => void decide(true)} disabled={pending}>
          Approve
        </Button>
        <Button variant="ghost" className="text-danger" onClick={() => void decide(false)} disabled={pending}>
          Reject
        </Button>
      </div>
    </div>
  );
}

export function ModelReview({ model }: { model: PendingModel }) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"approved" | "rejected" | null>(null);
  const [pending, start] = useTransition();

  function decide(approve: boolean) {
    setError(null);
    start(async () => {
      const res = await reviewModel(model.id, approve);
      if (!res.ok) return setError(res.error);
      setDone(approve ? "approved" : "rejected");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {model.manufacturer} {model.name}
        </p>
        <p className="text-xs text-fg-3">
          {model.equipment_type.replace(/_/g, " ")} · added by {model.submitted_by ? `@${model.submitted_by}` : "a deleted account"} on{" "}
          {when(model.created_at)}
        </p>
        <FormMessage>{error}</FormMessage>
      </div>
      {done ? (
        <span className="text-sm text-fg-2">{done === "approved" ? "Approved" : "Rejected"}</span>
      ) : (
        <div className="flex gap-1">
          <Button size="sm" onClick={() => decide(true)} disabled={pending}>
            Approve
          </Button>
          <Button size="sm" variant="ghost" className="text-danger" onClick={() => decide(false)} disabled={pending}>
            Reject
          </Button>
        </div>
      )}
    </div>
  );
}
