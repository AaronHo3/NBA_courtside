/**
 * OVR tiers, shared by the fantasy and NBA ratings. The thresholds mirror
 * `TIERS` in services/fantasy/app/engine/rating.py; keep the two in step.
 */

export type TierName =
  | 'Pink Diamond'
  | 'Diamond'
  | 'Amethyst'
  | 'Ruby'
  | 'Sapphire'
  | 'Emerald'
  | 'Gold'
  | 'Silver'
  | 'Bronze'

/** Lowest OVR for each tier, highest first. */
const TIER_FLOORS: ReadonlyArray<readonly [number, TierName]> = [
  [95, 'Pink Diamond'],
  [90, 'Diamond'],
  [85, 'Amethyst'],
  [80, 'Ruby'],
  [75, 'Sapphire'],
  [70, 'Emerald'],
  [60, 'Gold'],
  [50, 'Silver'],
  [Number.NEGATIVE_INFINITY, 'Bronze'],
]

export const TIER_NAMES: ReadonlyArray<TierName> = TIER_FLOORS.map(([, name]) => name)

/** Tier for an OVR, or null when the player is unrated. */
export function tierFor(ovr: number | null | undefined): TierName | null {
  if (ovr == null || Number.isNaN(ovr)) return null
  const hit = TIER_FLOORS.find(([floor]) => ovr >= floor)
  return hit ? hit[1] : 'Bronze'
}

/** CSS slug used in `--gx-tier-<slug>-*`; `'unrated'` for null. */
export function tierSlug(t: TierName | null): string {
  return t === null ? 'unrated' : t.toLowerCase().replace(/\s+/g, '-')
}
