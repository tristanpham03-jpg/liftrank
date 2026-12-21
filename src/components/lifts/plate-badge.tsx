/**
 * A personal best on the face of a bumper plate: the number in the hub, "Personal best" set
 * along the rim like a plate's lettering. `id` must be unique on the page (it names the rim path).
 */
export function PlateBadge({ id, value, caption, size = 76 }: { id: string; value: string; caption: string; size?: number }) {
  const rim = `rim-${id}`;
  const long = value.length > 4;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`Personal best: ${value} ${caption}`} className="shrink-0">
      <defs>
        <path id={rim} d="M50 50m-38 0a38 38 0 1 1 76 0a38 38 0 1 1-76 0" />
      </defs>
      <circle cx="50" cy="50" r="48" fill="var(--color-accent-fill)" />
      <circle cx="50" cy="50" r="30" fill="none" stroke="var(--color-accent-ink)" strokeOpacity="0.3" strokeWidth="1.2" />
      <text fontSize="9.5" fontWeight="700" letterSpacing="1.4" fill="var(--color-accent-ink)" fillOpacity="0.8">
        <textPath href={`#${rim}`} startOffset="25%" textAnchor="middle">
          PERSONAL BEST
        </textPath>
      </text>
      <text x="50" y={long ? 53 : 55} textAnchor="middle" fontSize={long ? 17 : 23} fontWeight="800" fill="var(--color-accent-ink)">
        {value}
      </text>
      <text x="50" y="68" textAnchor="middle" fontSize="9" fontWeight="600" fill="var(--color-accent-ink)" fillOpacity="0.8">
        {caption}
      </text>
    </svg>
  );
}
