/**
 * Machines that come both ways: loaded with plates, or with a pin in a weight stack. The logged number means
 * something different on each, so each is its own exercise with its own history and board. Added version → the
 * original one, whose muscles, weekly volume and similar exercises it shares.
 */
export const LOADING_TWINS: Record<string, string> = {
  "plate-loaded-chest-press": "machine-chest-press",
  "plate-loaded-shoulder-press": "machine-shoulder-press",
  "plate-loaded-pec-deck": "pec-deck",
  "plate-loaded-rear-delt-fly": "rear-delt-fly",
  "plate-loaded-lateral-raise": "machine-lateral-raise",
  "plate-loaded-lat-pulldown": "lat-pulldown",
  "plate-loaded-preacher-curl": "machine-preacher-curl",
  "plate-loaded-leg-extension": "leg-extension",
  "plate-loaded-seated-leg-curl": "seated-leg-curl",
  "plate-loaded-lying-leg-curl": "lying-leg-curl",
  "plate-loaded-calf-raise": "calf-raise",
  "plate-loaded-hip-abduction": "hip-abduction",
  "plate-loaded-hip-adduction": "hip-adduction",
  "plate-loaded-ab-crunch": "machine-ab-crunch",
  "pin-loaded-leg-press": "leg-press",
  "pin-loaded-hack-squat": "hack-squat",
  "pin-loaded-incline-chest-press": "incline-machine-chest-press",
  "pin-loaded-row": "machine-row",
  "pin-loaded-t-bar-row": "t-bar-row",
  "pin-loaded-chest-supported-row": "chest-supported-row",
  "pin-loaded-chest-supported-wide-grip-row": "chest-supported-wide-grip-row",
  "pin-loaded-chest-supported-close-grip-row": "chest-supported-close-grip-row",
  "pin-loaded-close-grip-lat-row": "machine-close-grip-lat-row",
};

const ADDED = Object.fromEntries(Object.entries(LOADING_TWINS).map(([added, original]) => [original, added]));

/** The same machine, loaded the other way. */
export const loadingTwin = (slug: string): string | undefined => LOADING_TWINS[slug] ?? ADDED[slug];

/** Copies the original's entry to its other version, for tables keyed by slug. */
export function withTwins<T>(table: Record<string, T>): Record<string, T> {
  const out = { ...table };
  for (const [added, original] of Object.entries(LOADING_TWINS)) if (original in table) out[added] = table[original];
  return out;
}

/** The same list with each added version right after its original (when both are in it). */
export function besideTwins<T extends { slug: string }>(list: T[]): T[] {
  const bySlug = new Map(list.map((e) => [e.slug, e]));
  return list.flatMap((e) => {
    if (bySlug.has(LOADING_TWINS[e.slug])) return [];
    const other = bySlug.get(ADDED[e.slug]);
    return other ? [e, other] : [e];
  });
}
