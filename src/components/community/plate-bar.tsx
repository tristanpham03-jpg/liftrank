import { cn } from "@/lib/cn";

const PLATES = [18, 18, 14, 11, 8]; // heavy ones on first

/**
 * SBLift's mark for a useful thread: a bar that gains a plate each time the author marks a comment helpful
 * (drawn up to five, the number says the rest). Drawn like the logo's plates.
 */
export function PlateBar({ count, className }: { count: number; className?: string }) {
  if (count < 1) return null;
  const plates = PLATES.slice(0, count);
  const w = 10 + plates.length * 5.5;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium text-fg-2 tabular", className)} data-testid="plate-bar">
      <svg width={w} height={20} viewBox={`0 0 ${w} 20`} aria-hidden className="text-accent">
        <rect x="0" y="9" width={w} height="2" rx="1" fill="currentColor" opacity="0.4" />
        {plates.map((h, i) => (
          <rect key={i} x={4 + i * 5.5} y={(20 - h) / 2} width="4" height={h} rx="1.4" fill="currentColor" />
        ))}
      </svg>
      {count} helpful
    </span>
  );
}

/** One plate: beside a comment the author marked helpful. */
export function PlateIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden>
      <rect x="0" y="6" width="14" height="2" rx="1" fill="currentColor" opacity="0.45" />
      <rect x="3" y="0" width="3.6" height="14" rx="1.3" fill="currentColor" />
      <rect x="7.8" y="2" width="3.2" height="10" rx="1.2" fill="currentColor" />
    </svg>
  );
}
