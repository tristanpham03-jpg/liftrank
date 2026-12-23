"use client";

import Link from "next/link";
import { useState } from "react";
import { Images, MessageSquareText, TrendingUp } from "lucide-react";
import { cn } from "@/lib/cn";

export type ProfileTab = "photos" | "posts" | "lifts";
const TABS = [
  { tab: "photos", label: "Photos", icon: Images },
  { tab: "posts", label: "Posts", icon: MessageSquareText },
  { tab: "lifts", label: "Lifts", icon: TrendingUp },
] as const;

/** The line moves on tap, before the content arrives. Tabs replace each other, so Back leaves the profile. */
export function ProfileTabs({ base, current }: { base: string; current: ProfileTab }) {
  const [tapped, setTapped] = useState<{ to: ProfileTab; from: ProfileTab } | null>(null);
  const shown = tapped?.from === current ? tapped.to : current;
  return (
    <nav aria-label="Profile" className="grid grid-cols-3">
      {TABS.map(({ tab, label, icon: Icon }) => (
        <Link
          key={tab}
          href={`${base}?tab=${tab}`}
          replace
          scroll={false}
          aria-current={shown === tab ? "page" : undefined}
          onClick={(e) => {
            if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) && tab !== current) setTapped({ to: tab, from: current });
          }}
          className={cn(
            "relative flex min-h-[52px] items-center justify-center gap-2 text-[15px] transition-colors",
            "after:absolute after:inset-x-5 after:bottom-0 after:h-[3px] after:rounded-t-full after:transition-colors",
            shown === tab ? "font-semibold text-fg after:bg-accent-fill" : "font-medium text-fg-2 after:bg-transparent hover:text-fg",
          )}
        >
          <Icon size={19} strokeWidth={shown === tab ? 2.1 : 1.8} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
