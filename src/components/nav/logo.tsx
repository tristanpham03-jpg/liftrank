/** The plate mark: three plates on a sleeve, seen edge-on. */
export function PlateMark({ size = 22, color = "var(--color-accent)", className }: { size?: number; color?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className}>
      <rect x="0" y="11" width="24" height="2" rx="1" fill={color} opacity={0.45} />
      <rect x="4" y="2" width="4.2" height="20" rx="1.6" fill={color} />
      <rect x="9.6" y="2" width="4.2" height="20" rx="1.6" fill={color} />
      <rect x="15.2" y="6" width="3.4" height="12" rx="1.4" fill={color} />
    </svg>
  );
}

/** Wordmark: the plate mark + SBLift. Community on: the name alone. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2 font-bold tracking-[-0.03em]" style={{ fontSize: size * 0.9 }}>
      <PlateMark size={size} className="comm:hidden" />
      SBLift
    </span>
  );
}
