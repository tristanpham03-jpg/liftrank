import { ThumbsUp } from "lucide-react";
import { cn } from "@/lib/cn";

/** How many comments the author marked helpful. Nothing until there's one. */
export function HelpfulCount({ count, className }: { count: number; className?: string }) {
  if (count < 1) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium text-fg-2 tabular", className)}>
      <ThumbsUp size={18} strokeWidth={1.8} className="text-accent" aria-hidden /> {count} helpful
    </span>
  );
}
