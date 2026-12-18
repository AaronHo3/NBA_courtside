import { type JSX, type ReactNode, useMemo, useState } from 'react'
import {
  assignSlots,
  type Change,
  type Mover,
  movers,
  rankLabel,
  tableRows,
  TREND_WINDOWS,
  type TrendRow,
  type TrendSeries,
  type TrendWindow,
} from './trends'
import { TierBadge } from './TierBadge'
import { TrendChart } from './TrendChart'
import { TrendSwatch } from './TrendMark'

export const MAX_CHART_PLAYERS = 6
const TABLE_PAGE = 100

type SortKey = 'ovr' | 'change' | 'name'

interface TrendsBoardProps {
  series: TrendSeries[]
  /** Every date in the data, ascending (ISO). The last one is "now" for every window. */
  dates: string[]
  /** Position groups for the filter, in display order. */
  positions: string[]
  /** Rating name, e.g. "NBA OVR" or "Fantasy OVR". */
  ratingLabel: string
  /** Method note shown under the controls. */
  note?: ReactNode
  /** Open a player's page (research profile, fantasy drawer). */
  onOpen?: (id: string) => void
  /** Shown instead of the board when there is no data. */
  empty?: string
}

function signed(delta: number): string {
  return delta > 0 ? `+${delta}` : delta < 0 ? `−${Math.abs(delta)}` : '0'
}

function Delta({ delta }: { delta: number }): JSX.Element {
  return <span className={`gx-trend-delta gx-digits ${delta > 0 ? 'gx-lead' : delta < 0 ? 'gx-trail' : ''}`}>{signed(delta)}</span>
}

function Toggle<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: ReadonlyArray<{ id: T; label: string }>
  value: T
  onChange: (v: T) => void
}): JSX.Element {
  return (
    <div className="gx-toggle" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className="gx-toggle__btn" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

function ChartButton({ s, on, onToggle }: { s: TrendSeries; on: boolean; onToggle: (id: string) => void }): JSX.Element {
  return (
    <button type="button" className="gx-trend-pick" aria-pressed={on} aria-label={`Show ${s.name} on the chart`} onClick={() => onToggle(s.id)}>
      <span aria-hidden="true">{on ? '●' : '○'}</span>
    </button>
  )
}

function Name({ s, onOpen }: { s: TrendSeries; onOpen?: (id: string) => void }): JSX.Element {
  return onOpen ? (
    <button type="button" className="gx-trend-name" onClick={() => onOpen(s.id)}>
      {s.name}
    </button>
  ) : (
    <span className="gx-trend-name">{s.name}</span>
  )
}

interface MoverListProps {
  title: string
  items: Mover[]
  /** Position rank label for a player ("2nd of 180 G"), or null when unranked. */
  rankOf: (id: string) => string | null
  selected: string[]
  onToggle: (id: string) => void
  onOpen?: (id: string) => void
}

function MoverList({ title, items, rankOf, selected, onToggle, onOpen }: MoverListProps): JSX.Element {
  return (
    <div className="gx-trend-movers">
      <h3 className="gx-trend-head">{title}</h3>
      {items.length === 0 ? (
        <p className="gx-trend-none">No {title.toLowerCase()} in this window.</p>
      ) : (
        <ul aria-label={title} className="gx-trend-list">
          {items.map((m) => {
            const r = rankOf(m.series.id)
            return (
              <li key={m.series.id} className="gx-trend-item">
                <ChartButton s={m.series} on={selected.includes(m.series.id)} onToggle={onToggle} />
                <Delta delta={m.delta} />
                <Name s={m.series} onOpen={onOpen} />
                <span className="gx-trend-pos">{m.series.positions.join('/') || '—'}</span>
                <TierBadge ovr={m.to} />
                {r ? <span className="gx-trend-rank">{r}</span> : null}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function changeValue(c: Change | 'new'): number {
  return c === 'new' ? Number.NEGATIVE_INFINITY : c.delta
}

function sortRows(rows: TrendRow[], key: SortKey, desc: boolean): TrendRow[] {
  const dir = desc ? -1 : 1
  const cmp = (a: TrendRow, b: TrendRow): number => {
    if (key === 'name') return dir * a.series.name.localeCompare(b.series.name)
    const va = key === 'ovr' ? a.ovr : changeValue(a.change)
    const vb = key === 'ovr' ? b.ovr : changeValue(b.change)
    return dir * (va - vb) || a.series.name.localeCompare(b.series.name)
  }
  return [...rows].sort(cmp)
}

/** Movers, the trend chart and the full table for one rating. Shared by the research and fantasy pages. */
export function TrendsBoard({ series, dates, positions, ratingLabel, note, onOpen, empty }: TrendsBoardProps): JSX.Element {
  const [win, setWin] = useState<TrendWindow>('7d')
  const [position, setPosition] = useState<string>('All')
  const [picked, setPicked] = useState<string[] | null>(null)
  const [slots, setSlots] = useState<Record<string, number>>({})
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'ovr', desc: true })
  const [showAll, setShowAll] = useState(false)

  const latest = dates[dates.length - 1] ?? ''
  const pos = position === 'All' ? null : position
  const byId = useMemo(() => new Map(series.map((s) => [s.id, s])), [series])
  const moves = useMemo(() => movers(series, win, latest, pos), [series, win, latest, pos])
  const rows = useMemo(() => tableRows(series, win, latest, pos), [series, win, latest, pos])
  const sorted = useMemo(() => sortRows(rows, sort.key, sort.desc), [rows, sort])
  const rowById = useMemo(() => new Map(rows.map((r) => [r.series.id, r])), [rows])

  const fallback = moves.risers[0]?.series.id ?? rows[0]?.series.id
  const selected = useMemo(() => picked ?? (fallback ? [fallback] : []), [picked, fallback])
  // Colour slots follow the player (assigned on add, kept until removed), never the list position.
  const slotMap = useMemo(() => assignSlots(slots, selected), [slots, selected])
  const chartSeries = selected.map((id) => byId.get(id)).filter((s): s is TrendSeries => Boolean(s))
  const contextPos = pos ?? chartSeries[0]?.positions[0] ?? null
  const context = contextPos ? series.filter((s) => s.positions.includes(contextPos) && !selected.includes(s.id)) : []

  if (series.length === 0 || !latest) {
    return <p className="gx-trend-empty">{empty ?? 'No trend data yet.'}</p>
  }

  /** Rank at the filtered position, or under "All" at the player's own (first) position, as in the table. */
  const rankOf = (id: string): string | null => {
    const r = rowById.get(id)
    return r?.rankPos ? rankLabel(r.rankPos, r.posLabel) : null
  }
  const describe = (s: TrendSeries): string => {
    const r = rankOf(s.id)
    const ovr = s.points[s.points.length - 1]?.ovr
    return [s.name, ovr === undefined ? null : `${ratingLabel} ${ovr}`, r].filter(Boolean).join(' · ')
  }
  const toggle = (id: string) => {
    const has = selected.includes(id)
    if (!has && selected.length >= MAX_CHART_PLAYERS) return
    const next = has ? selected.filter((x) => x !== id) : [...selected, id]
    setPicked(next)
    setSlots(assignSlots(slotMap, next))
  }
  const sortBy = (key: SortKey) => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== 'name' }))
  const ariaSort = (key: SortKey) => (sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none')
  const visible = showAll ? sorted : sorted.slice(0, TABLE_PAGE)
  const rankHead = pos ? `Rank at ${pos}` : 'Rank at pos'

  return (
    <section className="gx-trends">
      <div className="gx-trend-controls">
        <Toggle label="Window" options={TREND_WINDOWS} value={win} onChange={setWin} />
        <Toggle
          label="Position"
          options={[{ id: 'All', label: 'All' }, ...positions.map((p) => ({ id: p, label: p }))]}
          value={position}
          onChange={setPosition}
        />
      </div>
      {note ? <div className="gx-trend-note">{note}</div> : null}

      <div className="gx-trend-columns">
        <MoverList title="Risers" items={moves.risers} rankOf={rankOf} selected={selected} onToggle={toggle} onOpen={onOpen} />
        <MoverList title="Fallers" items={moves.fallers} rankOf={rankOf} selected={selected} onToggle={toggle} onOpen={onOpen} />
      </div>

      <figure className="gx-trend-figure">
        <figcaption className="gx-trend-legend">
          {chartSeries.map((s) => (
            <span key={s.id} className="gx-trend-chip">
              <TrendSwatch slot={slotMap[s.id]} />
              {s.name}
              {rankOf(s.id) ? <span className="gx-trend-rank"> · {rankOf(s.id)}</span> : null}
              <button type="button" className="gx-trend-remove" aria-label={`Remove ${s.name} from the chart`} onClick={() => toggle(s.id)}>
                ×
              </button>
            </span>
          ))}
          <span className="gx-trend-hint">
            {chartSeries.length >= MAX_CHART_PLAYERS ? `Up to ${MAX_CHART_PLAYERS} players.` : 'Pick players from the lists or the table.'}
            {contextPos ? ` Faint lines: other ${contextPos}.` : ''}
          </span>
        </figcaption>
        <TrendChart label={ratingLabel} dates={dates} series={chartSeries} context={context} describe={describe} slotOf={(s) => slotMap[s.id]} />
      </figure>

      {/* keyboard-scrollable on narrow screens; the caption names the table */}
      <div className="gx-trend-table-scroll" tabIndex={0} role="region" aria-label={`${ratingLabel} table`}>
      <table className="gx-trend-table">
        <caption className="gx-sr">
          {ratingLabel} for every player, {TREND_WINDOWS.find((w) => w.id === win)?.label.toLowerCase()} change
        </caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="gx-sr">Chart</span>
            </th>
            <th scope="col" aria-sort={ariaSort('name')}>
              <button type="button" className="gx-trend-sort" onClick={() => sortBy('name')}>
                Player
              </button>
            </th>
            <th scope="col">Pos</th>
            <th scope="col" aria-sort={ariaSort('ovr')}>
              <button type="button" className="gx-trend-sort" onClick={() => sortBy('ovr')}>
                {ratingLabel}
              </button>
            </th>
            <th scope="col" aria-sort={ariaSort('change')}>
              <button type="button" className="gx-trend-sort" onClick={() => sortBy('change')}>
                Change
              </button>
            </th>
            <th scope="col">Rank</th>
            <th scope="col">{rankHead}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((r) => (
            <tr key={r.series.id}>
              <td>
                <ChartButton s={r.series} on={selected.includes(r.series.id)} onToggle={toggle} />
              </td>
              <th scope="row">
                <Name s={r.series} onOpen={onOpen} />
                {r.series.team ? <span className="gx-trend-team"> {r.series.team}</span> : null}
              </th>
              <td>{r.series.positions.join('/') || '—'}</td>
              <td>
                <TierBadge ovr={r.ovr} />
              </td>
              <td>{r.change === 'new' ? <span className="gx-trend-new">new</span> : <Delta delta={r.change.delta} />}</td>
              <td className="gx-digits">{rankLabel(r.rankAll, null)}</td>
              <td className="gx-digits">{r.rankPos ? rankLabel(r.rankPos, r.posLabel) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {sorted.length > TABLE_PAGE && !showAll ? (
        <button type="button" className="gx-trend-more" onClick={() => setShowAll(true)}>
          Show all {sorted.length}
        </button>
      ) : null}
    </section>
  )
}
