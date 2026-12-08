import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ActivitySentence, timeAgo } from "@/components/feed/feed";
import type { FeedItem, WeightUnit } from "@/lib/types";

/** Home: the last day's PRs and passes from you, your friends and your groups, in a few lines. */
/** `since`: the start of the last day (ms), from the page. */
export function ActivityBox({ items, unit, meId, since }: { items: FeedItem[]; unit: WeightUnit; meId: string; since: number }) {
  const recent = items.filter((i) => i.type !== "joined_group" && Date.parse(i.created_at) >= since).slice(0, 3);
  return (
    <section aria-labelledby="home-activity-heading" className="glass-flat mt-3 rounded-[18px] px-4 py-3">
      <div className="flex items-center justify-between">
        <h2 id="home-activity-heading" className="text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">
          Activity
        </h2>
        <Link href="/activity" className="tap -mr-1 inline-flex items-center text-[13px] text-fg-2 hover:text-fg">
          See all <ChevronRight size={14} aria-hidden />
        </Link>
      </div>
      {recent.length ? (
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
      ) : (
        <p className="mt-1 text-[14px] text-fg-2">No new activity</p>
      )}
    </section>
  );
}
