import Link from "next/link";
import { ChevronRight, Dumbbell } from "lucide-react";

export type NextUp =
  | { kind: "active"; name: string }
  | { kind: "next"; name: string; exercises: number; dayId: string; doneToday: string | null }
  | { kind: "none" };

/** Home's one call to action: the session you're in, or the next day of your split (picked the way Training picks it). */
export function NextWorkout({ next }: { next: NextUp }) {
  const { href, label, title, detail, action } =
    next.kind === "active"
      ? { href: "/training", label: "Session in progress", title: next.name, detail: "Pick up where you left off.", action: "Resume" }
      : next.kind === "next"
        ? {
            href: `/training?day=${next.dayId}`,
            label: next.doneToday ? `Done today: ${next.doneToday}. Next up` : "Up next",
            title: next.name,
            detail: `${next.exercises} ${next.exercises === 1 ? "exercise" : "exercises"}`,
            action: next.doneToday ? "View" : "Open",
          }
        : { href: "/training", label: "No split yet", title: "Choose a split", detail: "Then your next workout shows up here.", action: "Choose" };
  return (
    <Link
      href={href}
      aria-label={`${label}: ${title}. ${action}`}
      className="flush mt-3 flex items-center gap-3 rounded-[16px] border border-accent/25 bg-elevated flat:-mt-3 flat:border-t-0 flat:border-line flat:bg-transparent px-4 py-3 transition-colors hover:border-accent/50"
      data-testid="next-workout"
    >
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-fill text-[var(--color-accent-ink)]">
        <Dumbbell size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] text-fg-2">{label}</span>
        <span className="block truncate text-[17px] font-semibold leading-tight">{title}</span>
        <span className="block text-[13px] text-fg-3">{detail}</span>
      </span>
      <span className="flex shrink-0 items-center gap-0.5 text-[14px] font-semibold text-accent">
        {action} <ChevronRight size={16} aria-hidden />
      </span>
    </Link>
  );
}
