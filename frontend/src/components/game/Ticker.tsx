import type { CSSProperties, JSX } from 'react'

/**
 * Ticker (spec: docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md, "Shared components"
 * item 3): one strip of short alert items, scrolling slowly, paused on hover or focus. The track
 * renders the list twice for a seamless loop; the copy is `aria-hidden` and `inert`, so items are
 * reachable once. Under reduced motion the copy is hidden and the list wraps (see game.css).
 * Plain `gx-` classes, no Tailwind.
 */

export interface TickerItem {
  id: string
  kind: string
  text: string
  onSelect?: () => void
}

const PX_PER_SECOND = 40
const APPROX_CHAR_PX = 7
const MIN_SECONDS = 20

/** Duration for one pass of the list at a slow, constant speed. */
function durationSeconds(items: readonly TickerItem[]): number {
  const chars = items.reduce((n, it) => n + it.kind.length + it.text.length + 5, 0)
  return Math.max(MIN_SECONDS, Math.round((chars * APPROX_CHAR_PX) / PX_PER_SECOND))
}

function ItemList({ items, copy }: { items: readonly TickerItem[]; copy?: boolean }): JSX.Element {
  return (
    <ul className="gx-ticker-list" aria-hidden={copy || undefined} inert={copy || undefined}>
      {items.map((it) => (
        <li key={it.id} className="gx-ticker-item">
          {it.onSelect ? (
            <button type="button" className="gx-ticker-link" onClick={it.onSelect}>
              <b className="gx-ticker-kind">{it.kind}</b> {it.text}
            </button>
          ) : (
            <span className="gx-ticker-link">
              <b className="gx-ticker-kind">{it.kind}</b> {it.text}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

export function Ticker({ items, label }: { items: TickerItem[]; label: string }): JSX.Element | null {
  if (items.length === 0) return null
  const style = { '--gx-ticker-duration': `${durationSeconds(items)}s` } as CSSProperties
  return (
    <section className="gx-ticker" aria-label={label}>
      <div className="gx-ticker-track" style={style}>
        <ItemList items={items} />
        <ItemList items={items} copy />
      </div>
    </section>
  )
}
