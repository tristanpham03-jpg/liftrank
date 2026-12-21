import { cn } from "@/lib/cn";

/** Fixed, static ambient light behind the app: the icy blue from two corners. Pure CSS gradients, no motion. */
export function AmbientBackground({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("ambient pointer-events-none fixed inset-0 -z-10 overflow-hidden", className)}>
      <div
        className="absolute inset-0"
        style={{
          background: [
            "radial-gradient(65% 45% at 100% 0%, rgba(155,216,249,0.18) 0%, rgba(155,216,249,0.05) 45%, rgba(155,216,249,0) 75%)",
            "radial-gradient(70% 45% at 0% 100%, rgba(155,216,249,0.10) 0%, rgba(155,216,249,0) 75%)",
            "linear-gradient(180deg, color-mix(in srgb, var(--color-bg), white 2%) 0%, var(--color-bg) 45%, color-mix(in srgb, var(--color-bg), black 5%) 100%)",
          ].join(", "),
        }}
      />
    </div>
  );
}

const GLOW = "radial-gradient(75% 110% at 95% 0%, rgba(155,216,249,0.22), rgba(155,216,249,0) 65%)";

/** Top-level translucent card. Optional ambient glow sits inside the card, behind content. */
export function GlassCard({
  glow = false,
  className,
  children,
  as: Tag = "section",
  ...props
}: React.HTMLAttributes<HTMLElement> & { glow?: boolean; as?: "section" | "div" | "article" }) {
  return (
    <Tag className={cn("glass relative overflow-hidden rounded-[var(--radius-panel)]", className)} {...props}>
      {glow ? (
        <span aria-hidden className="ambient pointer-events-none absolute inset-0" style={{ background: GLOW }} />
      ) : null}
      <div className="relative">{children}</div>
    </Tag>
  );
}

/** Nested surface inside a GlassCard: no blur, just a faint fill. */
export function GlassPanel({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("glass-flat rounded-[16px]", className)} {...props} />;
}
