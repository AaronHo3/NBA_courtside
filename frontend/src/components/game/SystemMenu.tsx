import type { JSX, ReactNode } from 'react'

export interface SystemMenuItem {
  id: string
  title: string
}

/**
 * Plain "system menu" layout for the data pages: a numbered section menu on the left (current item
 * marked with ▸ and aria-current) and the sections on the right. No cards, no glow, no tiers.
 */
export function SystemMenu({ label, items, activeId, onJump, hrefOf = (id) => `#${id}`, children }: {
  label: string
  items: ReadonlyArray<SystemMenuItem>
  activeId: string | null
  /** Scroll to a section instead of following the #id (for hash-routed apps, where #id would change route). */
  onJump?: (id: string) => void
  /** Link target for an item (hash-routed apps point every item at their own route so a new tab lands on the page). */
  hrefOf?: (id: string) => string
  children: ReactNode
}): JSX.Element {
  return (
    <div className="gx-sys">
      <nav aria-label={label} className="gx-sys-nav">
        <ol className="gx-sys-list">
          {items.map((it, i) => {
            const on = it.id === activeId
            return (
              <li key={it.id}>
                <a
                  href={hrefOf(it.id)}
                  className="gx-sys-link"
                  aria-current={on ? 'location' : undefined}
                  onClick={
                    onJump
                      ? (e) => {
                          e.preventDefault()
                          onJump(it.id)
                        }
                      : undefined
                  }
                >
                  <span className="gx-sys-mark" aria-hidden="true">
                    {on ? '▸' : ''}
                  </span>
                  <span className="gx-sys-index gx-digits">{String(i + 1).padStart(2, '0')}.</span> {it.title}
                </a>
              </li>
            )
          })}
        </ol>
      </nav>
      <div className="gx-sys-main">{children}</div>
    </div>
  )
}

export interface SystemRow {
  key: string
  label: string
  value: ReactNode
  detail?: ReactNode
  tone?: 'good' | 'bad'
}

const TONE_TEXT = { good: 'ok', bad: 'error' } as const

/** Key/value rows in place of stat tiles; a tone is also spelled out, never colour alone. */
export function SystemRows({ rows }: { rows: ReadonlyArray<SystemRow> }): JSX.Element {
  return (
    <dl className="gx-sys-rows">
      {rows.map((r) => (
        <div key={r.key} className="gx-sys-row">
          <dt className="gx-sys-key">{r.label}</dt>
          <dd className={`gx-sys-value${r.tone ? ` gx-sys-value--${r.tone}` : ''}`}>
            <span className="gx-digits">{r.value}</span>
            {r.tone && String(r.value).toLowerCase() !== TONE_TEXT[r.tone] ? <span className="gx-sys-tone"> ({TONE_TEXT[r.tone]})</span> : null}
            {r.detail ? <span className="gx-sys-detail">{r.detail}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  )
}
