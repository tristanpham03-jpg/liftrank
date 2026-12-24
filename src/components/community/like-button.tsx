"use client";

import { Heart } from "lucide-react";
import { useRef, useState } from "react";
import { likePostAction } from "@/app/(app)/community/actions";
import { cn } from "@/lib/cn";
import { GENERIC_ERROR } from "@/lib/errors";

// What you last chose on this visit. A feed brought back by Back was drawn before it.
const chosen = new Map<string, boolean>();

export function LikeButton({ postId, liked, count, className }: { postId: string; liked: boolean; count: number; className?: string }) {
  const [on, setOn] = useState(() => chosen.get(postId) ?? liked);
  const [error, setError] = useState<string | null>(null);
  const want = useRef(on);
  const saving = useRef(false);
  const shown = Math.max(0, count - (liked ? 1 : 0)) + (on ? 1 : 0);

  const choose = (v: boolean) => {
    want.current = v;
    chosen.set(postId, v);
    setOn(v);
  };

  // Fills at once. Taps while it saves aren't lost: the last one wins.
  async function tap() {
    let saved = on;
    choose(!on);
    setError(null);
    if (saving.current) return;
    saving.current = true;
    while (want.current !== saved) {
      const next = want.current;
      const r = await likePostAction(postId, next).catch(() => ({ ok: false as const, error: GENERIC_ERROR }));
      if (!r.ok) {
        choose(saved);
        setError(r.error);
        break;
      }
      saved = next;
    }
    saving.current = false;
  }

  return (
    <span className={cn("relative z-10 inline-flex items-center", className)}>
      <button
        type="button"
        aria-pressed={on}
        aria-label={`Like, ${shown} ${shown === 1 ? "like" : "likes"}`}
        onClick={tap}
        className={cn("tabular -my-2.5 -ml-2 inline-flex min-h-11 min-w-11 items-center gap-1.5 px-2 text-sm font-medium transition-transform active:scale-90 motion-reduce:transition-none", on ? "text-accent" : "text-fg-2")}
      >
        <Heart size={20} strokeWidth={1.8} fill={on ? "currentColor" : "none"} aria-hidden />
        {shown}
      </button>
      {error ? <span role="alert" className="text-[13px] text-danger">{error}</span> : null}
    </span>
  );
}
