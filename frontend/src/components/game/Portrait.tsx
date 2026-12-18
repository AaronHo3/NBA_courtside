import { useState } from 'react'
import { teamColor } from '../../fantasy/lib/teamColors'

/** ESPN's public headshot CDN, the same source the app's player data comes from; null without an ESPN id. */
export function portraitUrl(espnId: number | null | undefined): string | null {
  return espnId ? `https://a.espncdn.com/i/headshots/nba/players/full/${espnId}.png` : null
}

export function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean)
  return parts.length === 0 ? '?' : (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

interface PortraitProps {
  name: string
  espnId: number | null | undefined
  team: string | null | undefined
  size?: number
  /** A headshot URL to try first (e.g. the NBA CDN); the ESPN headshot is the fallback. */
  src?: string | null
  /** `cutout`: the transparent action cutout that fills a card's art (no frame, no fixed size). */
  variant?: 'round' | 'cutout'
}

/**
 * Player headshot. Tries `src`, then ESPN's headshot, then shows team-coloured initials; the box keeps its
 * size throughout, so nothing shifts. Never substitutes another player's image.
 */
export function Portrait({ name, espnId, team, size = 48, src, variant = 'round' }: PortraitProps) {
  const candidates = [src, portraitUrl(espnId)].filter((u, i, all): u is string => Boolean(u) && all.indexOf(u) === i)
  const key = candidates.join('|')
  // Keyed by the candidate list so a card reused for another player retries from the first image.
  const [failed, setFailed] = useState<{ key: string; n: number }>({ key, n: 0 })
  const n = failed.key === key ? failed.n : 0
  const url = candidates[n] ?? null
  const color = teamColor(team)
  if (variant === 'cutout') {
    if (!url) {
      return (
        <span className="gx-cutout gx-cutout--fallback" data-testid="portrait-fallback" role="img" aria-label={name} style={{ color: color.primary }}>
          <span>{initials(name)}</span>
        </span>
      )
    }
    return <img className="gx-cutout" src={url} alt={name} loading="lazy" decoding="async" onError={() => setFailed({ key, n: n + 1 })} />
  }
  const style = { width: size, height: size, borderColor: color.primary }
  if (!url) {
    return (
      <span className="portrait fallback gx-portrait gx-portrait--fallback" style={{ ...style, background: color.primary, fontSize: Math.max(9, Math.round(size * 0.36)) }} data-testid="portrait-fallback" aria-label={name} role="img">
        {initials(name)}
      </span>
    )
  }
  return <img className="portrait gx-portrait" src={url} alt={name} width={size} height={size} loading="lazy" style={style} onError={() => setFailed({ key, n: n + 1 })} />
}
