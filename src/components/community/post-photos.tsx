"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/cn";
import { frameRatio } from "@/lib/community/photo";
import type { PostPhoto } from "@/lib/community/types";

/**
 * A post's photos, edge to edge; several swipe sideways. `href`: tapping opens the post (feeds). Without it (the
 * post's own page) the whole picture shows, uncropped.
 */
export function PostPhotos({ photos, by, href, className }: { photos: PostPhoto[]; by: string; href?: string; className?: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [tries, setTries] = useState<Record<string, number>>({});
  if (!photos.length) return null;
  const many = photos.length > 1;
  const go = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: "smooth" });

  return (
    <div className={cn("relative z-10", className)} data-testid="post-photos">
      <div
        ref={strip}
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ aspectRatio: frameRatio(photos[0].width, photos[0].height) }}
      >
        {photos.map((p, i) => {
          const alt = many ? `Photo ${i + 1} of ${photos.length} by ${by}` : `Photo by ${by}`;
          const src = tries[p.path] ? `${p.url}?r=${tries[p.path]}` : p.url;
          const picture = (
            // Private and already resized: the image optimizer must not fetch or cache these.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={alt}
              width={p.width}
              height={p.height}
              loading="lazy"
              decoding="async"
              draggable={false}
              className={cn("h-full w-full", href ? "object-cover" : "object-contain")}
              onError={() => setFailed((f) => new Set(f).add(p.path))}
            />
          );
          return (
            <div key={p.path} className="h-full w-full shrink-0 snap-center bg-fg/[0.05]">
              {failed.has(p.path) ? (
                <button
                  type="button"
                  className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-sm text-fg-2"
                  onClick={() => {
                    setTries((t) => ({ ...t, [p.path]: (t[p.path] ?? 0) + 1 }));
                    setFailed((f) => new Set([...f].filter((x) => x !== p.path)));
                  }}
                >
                  <ImageOff size={22} aria-hidden />
                  Photo didn’t load. Tap to try again.
                </button>
              ) : href ? (
                <Link href={href} aria-label={`${alt}. Open post`} className="block h-full w-full">
                  {picture}
                </Link>
              ) : (
                picture
              )}
            </div>
          );
        })}
      </div>
      {many ? (
        <div className="absolute inset-x-0 bottom-0 flex justify-center pb-1">
          {photos.map((p, i) => (
            <button key={p.path} type="button" aria-label={`Show photo ${i + 1}`} aria-current={i === at ? "true" : undefined} onClick={() => go(i)} className="flex h-8 w-5 items-center justify-center">
              <span className={cn("h-[7px] w-[7px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.45)] transition-colors", i === at ? "bg-[#fff]" : "bg-[#fff]/50")} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
