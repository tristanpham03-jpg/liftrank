import Link from "next/link";
import { ChevronLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { FeedKind } from "@/lib/community/types";

const FEEDS: { kind: FeedKind; href: string; label: string }[] = [
  { kind: "community", href: "/community", label: "Community" },
  { kind: "following", href: "/community?feed=following", label: "Following" },
];
const PLACES = [
  { href: "/friends", label: "Friends" },
  { href: "/groups", label: "Groups" },
  { href: "/leaderboards", label: "Boards" },
];

/** The page's title is its switch: the feed you're in reads as the heading, the other waits beside it. */
export function CommunityNav({ feed }: { feed: FeedKind }) {
  return (
    <header>
      <h1 className="sr-only">Community</h1>
      <div className="flex items-center justify-between gap-3 pt-1">
        <nav aria-label="Feed" className="flex items-baseline gap-4">
          {FEEDS.map((f) => (
            <Link
              key={f.kind}
              href={f.href}
              aria-current={f.kind === feed ? "page" : undefined}
              className={cn("flex min-h-11 items-center text-[22px] font-bold min-[360px]:text-[25px] tracking-[-0.03em] transition-colors", f.kind === feed ? "text-fg" : "text-fg-3 hover:text-fg-2")}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        <Button asChild size="icon" aria-label="New post" className="shrink-0">
          <Link href="/community/new">
            <Plus size={21} strokeWidth={2.2} />
          </Link>
        </Button>
      </div>
      <nav aria-label="People and boards" className="mb-2 flex gap-5 min-[360px]:gap-6">
        {[{ href: "/community/people", label: "People" }, ...PLACES].map((l) => (
          <Link key={l.href} href={l.href} className="flex min-h-11 items-center text-[15px] font-medium text-fg-2 hover:text-fg">
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

/** On Friends, Groups and Boards: the way back to Community, and across to the other two. Always the same place, whatever page came before. */
export function PlacesNav({ current }: { current: "/friends" | "/groups" | "/leaderboards" }) {
  return (
    <nav aria-label="Community" className="mb-1 flex items-center gap-3 text-[14px] font-medium min-[360px]:gap-6 min-[360px]:text-[15px]">
      <Link href="/community" className="-ml-1.5 flex min-h-11 items-center gap-0.5 text-fg-2 hover:text-fg">
        <ChevronLeft size={19} aria-hidden /> Community
      </Link>
      {PLACES.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.href === current ? "page" : undefined} className={cn("flex min-h-11 items-center", l.href === current ? "font-semibold text-fg" : "text-fg-2 hover:text-fg")}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
