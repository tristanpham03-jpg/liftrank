import { formatNumber } from "@/lib/scoring";
import type { SetChange } from "@/lib/training";
import type { WeightUnit } from "@/lib/types";
import { cn } from "@/lib/cn";

/** What went up since last time, in words: a green "+10 lb" / "+1 rep" chip, and any drop as plain grey text. */
export function ChangeTag({ change, unit, className }: { change: SetChange; unit: WeightUnit; className?: string }) {
  const { weight, reps } = change;
  const lb = (n: number) => `${formatNumber(Math.abs(n))} ${unit}`;
  const rp = (n: number) => `${Math.abs(n)} rep${Math.abs(n) === 1 ? "" : "s"}`;
  const ups = [weight > 0 ? `+${lb(weight)}` : null, reps > 0 ? `+${rp(reps)}` : null].filter(Boolean) as string[];
  const downs = [weight < 0 ? `−${lb(weight)}` : null, reps < 0 ? `−${rp(reps)}` : null].filter(Boolean) as string[];
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-sans tracking-normal", className)} data-testid="set-improved">
      <span className="sr-only">Since last time:</span>
      {ups.map((t) => (
        <span key={t} className="whitespace-nowrap rounded-full bg-success/15 px-2 py-0.5 text-[12px] font-semibold text-success tabular">
          {t}
        </span>
      ))}
      {downs.map((t) => (
        <span key={t} className="whitespace-nowrap text-[12px] font-medium text-fg-3 tabular">
          {t}
        </span>
      ))}
    </span>
  );
}
