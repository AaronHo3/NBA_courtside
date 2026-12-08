import type { JSX } from 'react'
import { tierFor, tierSlug } from './tiers'

interface TierBadgeProps {
  ovr: number | null | undefined
  /** Why the player is unrated; shown as the tooltip. */
  reason?: string | null
}

/** Compact "OVR Tier" pill for tables. The tier colour is only an outline; the label is always text. */
export function TierBadge({ ovr, reason }: TierBadgeProps): JSX.Element {
  const tier = tierFor(ovr)
  if (tier === null) {
    return (
      <span className="gx-tier gx-tier--unrated" title={reason ?? undefined}>
        <span aria-hidden="true">—</span>
        <span className="gx-sr">{reason ? `unrated: ${reason}` : 'unrated'}</span>
      </span>
    )
  }
  return (
    <span className={`gx-tier gx-tier--${tierSlug(tier)}`} title={reason ?? undefined}>
      <span className="gx-digits">{ovr}</span> {tier}
    </span>
  )
}
