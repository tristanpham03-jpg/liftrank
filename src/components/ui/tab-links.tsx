"use client";

import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { Glider } from "@/components/ui/motion";

/**
 * Link tabs (scope, mode). The pill moves on tap, before the next page arrives, so the
 * control answers in a frame even when the server takes longer.
 */
export function TabLinks({
  items,
  className,
}: {
  items: { href: string; label: string; active: boolean; disabled?: boolean }[];
  className?: string;
}) {
  const current = items.find((i) => i.active)?.href ?? null;
  const [tapped, setTapped] = useState<{ href: string; from: string | null } | null>(null);
  // A tap only counts until the page it started from changes.
  const shown = tapped && tapped.from === current ? tapped.href : current;
  return (
    <nav className={cn("glass-flat glide flex gap-1 rounded-full p-1", className)}>
      <Glider className="pearl rounded-full" />
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          scroll={false}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            if (item.href !== current) setTapped({ href: item.href, from: current });
          }}
          aria-current={item.href === shown ? "page" : undefined}
          className={cn(
            "flex-1 text-center rounded-full px-3 py-2 text-sm font-semibold transition-colors",
            item.href === shown ? "text-accent-ink" : "text-fg-2 hover:text-fg",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
