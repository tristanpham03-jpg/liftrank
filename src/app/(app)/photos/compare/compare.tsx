"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { Sheet } from "@/components/community/post-card";
import { cn } from "@/lib/cn";
import { POSES, photoUrl, pickPair, type Pose, type ProgressPhoto } from "@/lib/community/progress";
import { shortDay } from "@/lib/dates";
import { segment } from "../photo-details";

type Pair = [string, string];

/**
 * Two photos of one pose, older on the left. Tap a side, then a photo in the strip, to swap that side. The pair is in
 * the address, so Back and refresh keep it; `children` (the training) follows from the server a moment later.
 */
export function Compare({ pose, photos, pair, children }: { pose: Pose; photos: ProgressPhoto[]; pair: Pair | null; children: React.ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [shown, show] = useOptimistic<Pair | null>(pair);
  const [side, setSide] = useState<0 | 1>(1);
  const two = shown?.map((id) => photos.find((p) => p.id === id)!) ?? [];

  function choose(id: string) {
    if (!shown || shown.includes(id)) return;
    const other = shown[side === 0 ? 1 : 0];
    const next = pickPair(photos, pose, other, id);
    if (!next) return;
    const ids: Pair = [next[0].id, next[1].id];
    // Older stays left, so the side you're changing can move.
    setSide(ids[0] === id ? 0 : 1);
    start(() => {
      show(ids);
      router.replace(`/photos/compare?pose=${pose}&a=${ids[0]}&b=${ids[1]}`, { scroll: false });
    });
  }

  return (
    <div className="space-y-3">
      <nav aria-label="Pose" className="grid grid-cols-3 rounded-[13px] bg-fg/[0.06] p-[3px]">
        {POSES.map((p) => (
          <Link
            key={p.value}
            href={`/photos/compare?pose=${p.value}`}
            replace
            scroll={false}
            aria-current={p.value === pose ? "page" : undefined}
            className={segment(p.value === pose)}
          >
            {p.label}
          </Link>
        ))}
      </nav>

      {two.length === 2 ? (
        <Sheet className="p-2">
          <div className="grid grid-cols-2 gap-1.5">
            {two.map((p, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={photos.length > 2 ? side === i : undefined}
                aria-label={`${i === 0 ? "Before" : "After"}, ${shortDay(p.taken_on)}`}
                onClick={() => setSide(i as 0 | 1)}
                className={cn(
                  "relative block aspect-[3/4] overflow-hidden bg-fg/[0.06]",
                  i === 0 ? "rounded-l-[16px] rounded-r-[4px]" : "rounded-l-[4px] rounded-r-[16px]",
                  photos.length > 2 && side === i && "after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_3px_var(--color-accent-fill)] after:content-['']",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl(p.path)} alt="" draggable={false} className="h-full w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#000]/65 to-transparent px-3.5 pb-2.5 pt-10 text-left text-[15px] font-semibold text-[#fff]">{shortDay(p.taken_on)}</span>
              </button>
            ))}
          </div>
          {photos.length > 2 ? (
            <ul className="-mx-2 mt-2 flex gap-2 overflow-x-auto px-2 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Your photos">
              {photos.map((p) => {
                const on = shown!.includes(p.id);
                return (
                  <li key={p.id} className="shrink-0">
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-label={shortDay(p.taken_on)}
                      onClick={() => choose(p.id)}
                      className={cn("relative block h-[84px] w-[66px] overflow-hidden rounded-[11px] bg-fg/[0.06]", on ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "opacity-80")}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photoUrl(p.path, true)} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
                      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#000]/70 to-transparent px-1.5 pb-1 pt-5 text-left text-[11px] font-semibold leading-tight text-[#fff]">{shortDay(p.taken_on)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </Sheet>
      ) : null}
      <div className={cn("transition-opacity", pending && "opacity-50")} aria-busy={pending}>
        {children}
      </div>
    </div>
  );
}
