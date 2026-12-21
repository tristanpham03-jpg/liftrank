import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ActivitySentence, timeAgo } from "@/components/feed/feed";
import type { FeedItem, WeightUnit } from "@/lib/types";

/** Home: the last day's PRs and passes from you, your friends and your groups, in a few lines. */
/** `since`: the start of the last day (ms), from the page. */
export function ActivityBox({ items, unit, meId, since }: { items: FeedItem[]; unit: WeightUnit; meId: string; since: number }) {
  const recent = items.filter((i) => i.type !== "joined_group" && Date.parse(i.created_at) >= since).slice(0, 3);
  // Nothing new: one quiet line, not a box.
  if (!recent.length)
    return (
      <section aria-labelledby="home-activity-heading" className="mt-3 flex items-center justify-between px-1 text-[13px] flat:px-0">
        <h2 id="home-activity-heading" className="sr-only">
          Activity
        </h2>
        <p className="text-fg-3">No new activity</p>
        <Link href="/activity" className="tap -mr-1 inline-flex items-center text-fg-2 hover:text-fg">
          Activity <ChevronRight size={14} aria-hidden />
        </Link>
      </section>
    );
  return (
    <section aria-labelledby="home-activity-heading" className="flush glass-flat mt-3 rounded-[16px] flat:-mt-px px-4 py-3">
      <div className="flex items-center justify-between">
        <h2 id="home-activity-heading" className="text-[15px] font-semibold">
          Activity
        </h2>
        <Link href="/activity" className="tap -mr-1 inline-flex items-center text-[13px] text-fg-2 hover:text-fg">
          See all <ChevronRight size={14} aria-hidden />
        </Link>
      </div>
      <ul className="mt-1.5 space-y-1.5">
        {recent.map((i) => (
          <li key={i.id} className="flex items-baseline gap-2 text-[14px] text-fg-2">
            <span className="min-w-0 flex-1">
              <ActivitySentence item={i} unit={unit} meId={meId} />
            </span>
            <span className="shrink-0 text-[12px] text-fg-3">{timeAgo(i.created_at)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
