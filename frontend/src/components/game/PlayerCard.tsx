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

/** A short labelled flag under the stats, e.g. "added wk 2". Tone adds colour; the text always carries the meaning. */
export interface CardTag {
  text: string
  tone?: 'good' | 'bad'
  title?: string
}

export interface PlayerCardProps {
  name: string
  team: string | null | undefined
  espnId: number | null | undefined
  /** Headshot URL used instead of the ESPN one (NBA research cards use the NBA CDN). */
  portraitSrc?: string | null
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
  /** 'upgraded' adds a glow and a "▲ upgraded" marker; 'dimmed' mutes the tier border and adds a "▼ below expectation" marker. */
  accent?: 'upgraded' | 'dimmed'
  tags?: CardTag[]
  /** Greys the whole card out (e.g. a player no longer on the team). Pair it with a tag saying why: fading alone carries no meaning for screen readers. */
  faded?: boolean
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

interface SinceLine {
  text: string
  className: string
}

function sinceLine(ovr: number, preseasonOvr: number): SinceLine {
  const delta = Math.round(ovr - preseasonOvr)
  if (delta === 0) return { text: 'no change since preseason', className: 'gx-card-since' }
  const up = delta > 0
  return {
    text: `${up ? '▲' : '▼'} ${Math.abs(delta)} since preseason`,
    className: `gx-card-since ${up ? 'gx-lead' : 'gx-trail'}`,
  }
}

/** Everything visible besides name, rating and tier, for the accessible description. */
function cardDescription(parts: ReadonlyArray<string | null | undefined | false>, ratingLabel: string, ratingHelp: string): string {
  const shown = parts.filter((part): part is string => Boolean(part))
  return [...shown, `${ratingLabel}: ${ratingHelp}`].join('. ')
}

export function PlayerCard(props: PlayerCardProps): JSX.Element {
  const { name, team, espnId, portraitSrc, positions, ovr, ratingLabel, ratingHelp, owner, stats = [], preseasonOvr, accent, tags = [], faded, demo, size = 'full', selected, onOpen } = props
  const helpId = useId()
  const rated = hasRating(ovr)
  const tier = tierFor(ovr)
  const tierLabel = tier ?? 'Unrated'
  const label = rated ? `${name}, ${ratingLabel} ${ovr}, ${tierLabel}` : `${name}, ${ratingLabel}, ${tierLabel}`
  const meta = metaLine(team, positions, owner)
  const showDetail = size !== 'mini'
  const shownStats = showDetail ? stats.slice(0, MAX_STATS) : []
  const since = showDetail && rated && preseasonOvr != null && !Number.isNaN(preseasonOvr) ? sinceLine(ovr, preseasonOvr) : null
  const description = cardDescription(
    [
      showDetail && meta,
      shownStats.map((stat) => `${stat.label} ${stat.value}`).join(', '),
      since?.text,
      accent === 'upgraded' && 'upgraded',
      accent === 'dimmed' && 'below expectation',
      tags.map((tag) => tag.text).join(', '),
      demo && 'demo',
    ],
    ratingLabel,
    ratingHelp,
  )

  const className = [
    'gx-card',
    `gx-card--${size}`,
    `gx-card--tier-${tierSlug(tier)}`,
    accent ? `gx-card--${accent}` : '',
    faded ? 'gx-card--faded' : '',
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
        <Portrait name={name} espnId={espnId} src={portraitSrc} team={team} size={PORTRAIT_SIZE[size]} />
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
      {since && <span className={since.className}>{since.text}</span>}
      {showDetail && accent === 'upgraded' && <span className="gx-card-upgraded">▲ upgraded</span>}
      {showDetail && accent === 'dimmed' && <span className="gx-card-dimmed-mark">▼ below expectation</span>}
      {showDetail && tags.length > 0 && (
        <span className="gx-card-tags">
          {tags.map((tag) => (
            <span className={`gx-card-tag${tag.tone ? ` gx-card-tag--${tag.tone}` : ''}`} key={tag.text} title={tag.title}>
              {tag.text}
            </span>
          ))}
        </span>
      )}
      {demo && <span className="gx-card-demo">demo</span>}
      <span id={helpId} className="gx-sr">{description}</span>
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
