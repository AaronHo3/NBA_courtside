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
export const TIER_FLOORS: ReadonlyArray<readonly [number, TierName]> = [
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

/**
 * Fallback plot colours per tier: the dark-theme `--gx-tier-<slug>-a` values in game.css (keep in
 * step), and the unrated ink for Unrated so those markers stay visible. Prefer tierPlotColours().
 */
export const TIER_COLOURS: Record<TierName | 'Unrated', string> = {
  'Pink Diamond': '#ff8cc6',
  Diamond: '#b8ecfa',
  Amethyst: '#9b7bff',
  Ruby: '#ef5a6c',
  Sapphire: '#5f8ff0',
  Emerald: '#3fbf82',
  Gold: '#e0a63a',
  Silver: '#c9ccd2',
  Bronze: '#c07a4a',
  Unrated: '#a19b91',
}

/** Plot colours for the current theme, read from game.css (Plotly cannot read CSS variables itself). */
export function tierPlotColours(): Record<TierName | 'Unrated', string> {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  const out = { ...TIER_COLOURS }
  for (const name of TIER_NAMES) out[name] = read(`--gx-tier-${tierSlug(name)}-a`, TIER_COLOURS[name])
  out.Unrated = read('--gx-tier-unrated-ink', TIER_COLOURS.Unrated)
  return out
}
