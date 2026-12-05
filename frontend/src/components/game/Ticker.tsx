import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type JSX, type Ref } from 'react'

/**
 * Ticker (spec: docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md, "Shared components"
 * item 3): one strip of short alert items, scrolling slowly, paused on hover or focus. The track
 * scrolls only when one copy of the list overflows the strip (measured with ResizeObserver; without
 * it the ticker stays static). Then it renders the list twice for a seamless loop; the copy is
 * `aria-hidden` and `inert`, so items are reachable once. While focus is inside, the strip goes
 * static (wrapped, copy removed, scrollLeft reset) so the focused item is in view. A scrolling strip
 * also gets a pause toggle, since touch screens have no hover and iOS does not focus a tapped button
 * (WCAG 2.2.2 asks for a pause control on moving content anyway). Reduced motion is handled in game.css.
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

function ItemList({
  items,
  copy,
  probe,
  listRef,
}: {
  items: readonly TickerItem[]
  copy?: boolean
  probe?: boolean
  listRef?: Ref<HTMLUListElement>
}): JSX.Element {
  return (
    <ul ref={listRef} className={probe ? 'gx-ticker-list gx-ticker-probe' : 'gx-ticker-list'} role="list" aria-hidden={copy || undefined} inert={copy || undefined}>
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

/** Width available to content: clientWidth (includes padding) minus horizontal padding. */
function contentWidth(el: HTMLElement): number {
  const cs = getComputedStyle(el)
  const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
  return el.clientWidth - pad
}

export function Ticker({ items, label }: { items: TickerItem[]; label: string }): JSX.Element | null {
  const stripRef = useRef<HTMLElement>(null)
  const probeRef = useRef<HTMLUListElement>(null)
  const [overflows, setOverflows] = useState(false)
  const [focused, setFocused] = useState(false)
  const [paused, setPaused] = useState(false)

  // Measured on a hidden nowrap probe, so the answer never depends on the visible layout mode.
  const measure = useCallback(() => {
    const strip = stripRef.current
    const probe = probeRef.current
    if (strip && probe) setOverflows(probe.offsetWidth > contentWidth(strip))
  }, [])

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined
    const strip = stripRef.current
    const probe = probeRef.current
    if (!strip || !probe) return undefined
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(strip)
    observer.observe(probe)
    return () => observer.disconnect()
  }, [measure, items])

  useLayoutEffect(() => {
    if (focused && stripRef.current) stripRef.current.scrollLeft = 0
  }, [focused])

  if (items.length === 0) return null
  const live = overflows && !focused
  const className = ['gx-ticker', live && 'gx-ticker--live', overflows && 'gx-ticker--scrolls', paused && 'gx-ticker--paused'].filter(Boolean).join(' ')
  const style = { '--gx-ticker-duration': `${durationSeconds(items)}s` } as CSSProperties
  return (
    <section
      ref={stripRef}
      className={className}
      aria-label={label}
    >
      {/* Focus is tracked on the track only: focusing the pause button must not stop the strip it controls. */}
      <div
        className="gx-ticker-track"
        style={style}
        onFocus={() => setFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false)
        }}
      >
        <ItemList items={items} />
        {live ? <ItemList items={items} copy /> : null}
      </div>
      <ItemList items={items} copy probe listRef={probeRef} />
      {overflows ? (
        <button type="button" className="gx-ticker-pause" aria-label="Pause ticker" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
          <span aria-hidden="true">{paused ? '▶' : '❚❚'}</span>
        </button>
      ) : null}
    </section>
  )
}
