import { useId, type JSX, type ReactNode } from 'react'
import { Portrait } from './Portrait'
import { tierFor, tierSlug } from './tiers'

/**
 * Collectible player card (spec: docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md).
 * Styles live in ./game.css under `gx-card`; no Tailwind here, so fantasy code can import it.
 */

export type CardSize = 'full' | 'mini' | 'row'

export interface CardStat {
  label: string
  value: string
}

export interface PlayerCardProps {
  name: string
  team: string | null | undefined
  espnId: number | null | undefined
  positions: string[]
  ovr: number | null | undefined
  /** e.g. "Fantasy OVR" */
  ratingLabel: string
  /** Tooltip text: which rating this is and how it is made. */
  ratingHelp: string
  /** "yours" | team name | "free agent" | "IR" */
  owner?: string
  /** Up to three are shown. */
  stats?: CardStat[]
  preseasonOvr?: number | null
  accent?: 'upgraded' | 'dimmed'
  /** Shows the "demo" flag. */
  demo?: boolean
  size?: CardSize
  selected?: boolean
  onOpen?: () => void
}

const MAX_STATS = 3
const PORTRAIT_SIZE: Record<CardSize, number> = { full: 72, mini: 36, row: 36 }

function hasRating(ovr: number | null | undefined): ovr is number {
  return ovr != null && !Number.isNaN(ovr)
}

function metaLine(team: string | null | undefined, positions: string[], owner: string | undefined): string {
  return [team, positions.join('/'), owner].filter((part): part is string => Boolean(part)).join(' · ')
}

function SincePreseason({ ovr, preseasonOvr }: { ovr: number; preseasonOvr: number }) {
  const delta = Math.round(ovr - preseasonOvr)
  if (delta === 0) return <span className="gx-card-since">no change since preseason</span>
  const up = delta > 0
  return (
    <span className={`gx-card-since ${up ? 'gx-lead' : 'gx-trail'}`}>
      {`${up ? '▲' : '▼'} ${Math.abs(delta)} since preseason`}
    </span>
  )
}

export function PlayerCard(props: PlayerCardProps): JSX.Element {
  const { name, team, espnId, positions, ovr, ratingLabel, ratingHelp, owner, stats = [], preseasonOvr, accent, demo, size = 'full', selected, onOpen } = props
  const helpId = useId()
  const rated = hasRating(ovr)
  const tier = tierFor(ovr)
  const tierLabel = tier ?? 'Unrated'
  const label = `${name}, ${ratingLabel} ${rated ? ovr : 'not rated'}, ${tierLabel}`
  const meta = metaLine(team, positions, owner)
  const showDetail = size !== 'mini'
  const shownStats = showDetail ? stats.slice(0, MAX_STATS) : []
  const showSince = showDetail && rated && preseasonOvr != null && !Number.isNaN(preseasonOvr)

  const className = [
    'gx-card',
    `gx-card--${size}`,
    `gx-card--tier-${tierSlug(tier)}`,
    accent ? `gx-card--${accent}` : '',
    selected ? 'gx-card--selected' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const body: ReactNode = (
    <span className="gx-card-in">
      <span className="gx-card-top">
        <span className="gx-card-ovr gx-digits" title={ratingHelp}>
          {rated ? ovr : '—'}
        </span>
        <span className="gx-card-tier">{tierLabel}</span>
      </span>
      <span className="gx-card-face">
        <Portrait name={name} espnId={espnId} team={team} size={PORTRAIT_SIZE[size]} />
      </span>
      <span className="gx-card-id">
        <span className="gx-card-name">{name}</span>
        {showDetail && meta && <span className="gx-card-meta">{meta}</span>}
      </span>
      {shownStats.length > 0 && (
        <span className="gx-card-stats">
          {shownStats.map((stat) => (
            <span className="gx-card-stat" key={stat.label}>
              <span className="gx-card-stat-value gx-digits">{stat.value}</span>
              <span className="gx-card-stat-label">{stat.label}</span>
            </span>
          ))}
        </span>
      )}
      {showSince && <SincePreseason ovr={ovr} preseasonOvr={preseasonOvr} />}
      {demo && <span className="gx-card-demo">demo</span>}
      <span id={helpId} className="gx-sr">{`${ratingLabel}: ${ratingHelp}`}</span>
    </span>
  )

  if (!onOpen) {
    return (
      <div className={className} role="group" aria-label={label} aria-describedby={helpId}>
        {body}
      </div>
    )
  }
  return (
    <button
      type="button"
      className={`${className} gx-card--open`}
      aria-label={label}
      aria-describedby={helpId}
      aria-pressed={selected === undefined ? undefined : selected}
      onClick={onOpen}
    >
      {body}
    </button>
  )
}
