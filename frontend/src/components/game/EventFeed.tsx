import type { JSX } from 'react'

export interface FeedItem {
  id: string
  /** "Q2 5:31" */
  stamp: string
  text: string
  /** "54–51" */
  score?: string
  /** A provider flag shown as a small chip, e.g. "video". */
  flag?: string
  /** Dimmed (e.g. a duplicate copy of an action). */
  muted?: boolean
}

interface EventFeedProps {
  items: FeedItem[]
  label: string
  selectedId: string | null
  onSelect: (id: string) => void
  /** Shown instead of the list when there are no items. */
  empty: string
}

/** Play-by-play as a ticker-styled feed: one selectable line per action, in source order. Static, no motion. */
export function EventFeed({ items, label, selectedId, onSelect, empty }: EventFeedProps): JSX.Element {
  if (items.length === 0) return <p className="gx-feed-empty">{empty}</p>
  return (
    <ol aria-label={label} className="gx-feed">
      {items.map((it) => (
        <li key={it.id} className={`gx-feed-item${it.muted ? ' gx-feed-item--muted' : ''}`}>
          <button type="button" className="gx-feed-hit" aria-pressed={selectedId === it.id} onClick={() => onSelect(it.id)}>
            <span className="gx-feed-stamp gx-digits">{it.stamp}</span>
            <span className="gx-feed-text">{it.text}</span>
            {it.score ? <span className="gx-feed-score gx-digits">{it.score}</span> : null}
            {it.flag ? <span className="gx-feed-flag">{it.flag}</span> : null}
          </button>
        </li>
      ))}
    </ol>
  )
}
