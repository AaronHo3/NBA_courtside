import type { JSX } from 'react'
import { TrendMark } from './TrendMark'
import { spreadLabels, type TrendSeries } from './trends'
import { TIER_FLOORS } from './tiers'

interface TrendChartProps {
  /** Rating name for the summary, e.g. "NBA OVR". */
  label: string
  /** Every date in the data, ascending (ISO). Sets the time axis. */
  dates: string[]
  /** Selected players, drawn bold in distinct colours (the board caps this at six). */
  series: TrendSeries[]
  /** Other players for context, drawn faint behind. */
  context?: TrendSeries[]
  /** Hover text for a selected line, e.g. name, OVR and position rank. */
  describe?: (s: TrendSeries) => string
  /** Colour/marker slot of a selected series (default: its index). Keeps a player's colour when others leave. */
  slotOf?: (s: TrendSeries, index: number) => number
  height?: number
}

const W = 720
const PAD = { left: 34, right: 12, top: 10, bottom: 24 }
/** Lines named at their ends (more would crowd; the legend and table carry the rest). */
const MAX_END_LABELS = 4
const LABEL_GUTTER = 132
const LABEL_GAP = 12
const LABEL_CHARS = 18

const clip = (name: string): string => (name.length > LABEL_CHARS ? `${name.slice(0, LABEL_CHARS - 1)}…` : name)
const Y_MIN = 40
const Y_MAX = 99
const GRID = TIER_FLOORS.map(([floor]) => floor).filter(Number.isFinite)

const dayOf = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 86_400_000

function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** OVR over time on a real date axis (inline SVG, no animation). Tier floors are the gridlines. */
export function TrendChart({ label, dates, series, context = [], describe, slotOf = (_s, i) => i, height = 260 }: TrendChartProps): JSX.Element {
  const labelled = series.length > 0 && series.length <= MAX_END_LABELS
  const right = labelled ? LABEL_GUTTER : PAD.right
  const first = dates.length ? dayOf(dates[0]) : 0
  const last = dates.length ? dayOf(dates[dates.length - 1]) : 0
  const span = Math.max(last - first, 1)
  const x = (iso: string) => PAD.left + ((dayOf(iso) - first) / span) * (W - PAD.left - right)
  const y = (ovr: number) => PAD.top + ((Y_MAX - ovr) / (Y_MAX - Y_MIN)) * (height - PAD.top - PAD.bottom)
  const path = (s: TrendSeries) => s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.ovr).toFixed(1)}`).join('')
  const summary =
    series.length > 0
      ? `${label} over time for ${series.map((s) => `${s.name} (${s.points[s.points.length - 1]?.ovr ?? '—'})`).join(', ')}`
      : `${label} over time`
  const ends = series.map((s) => s.points[s.points.length - 1] as TrendSeries['points'][number] | undefined)
  const labelYs = labelled ? spreadLabels(ends.map((p) => (p ? y(p.ovr) : PAD.top) + 4), LABEL_GAP, PAD.top + 8, height - PAD.bottom) : []
  const ticks = [...new Set(dates.length > 1 ? [dates[0], dates[Math.floor((dates.length - 1) / 2)], dates[dates.length - 1]] : dates)]

  return (
    <svg className="gx-trend-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={summary}>
      <g className="gx-trend-grid" aria-hidden="true">
        {GRID.map((floor) => (
          <g key={floor}>
            <line x1={PAD.left} x2={W - right} y1={y(floor)} y2={y(floor)} />
            <text x={PAD.left - 6} y={y(floor) + 3} textAnchor="end">
              {floor}
            </text>
          </g>
        ))}
        {ticks.map((d) => (
          <text key={d} className="gx-trend-tick" x={x(d)} y={height - 6} textAnchor="middle">
            {shortDate(d)}
          </text>
        ))}
      </g>
      <g aria-hidden="true">
        {context.map((s) => (
          <path key={s.id} className="gx-trend-context" d={path(s)} />
        ))}
        {series.map((s, i) =>
          s.points.length > 1 ? (
            <path key={s.id} className={`gx-trend-line gx-trend-c${slotOf(s, i)}`} d={path(s)}>
              {describe ? <title>{describe(s)}</title> : null}
            </path>
          ) : null,
        )}
        {series.map((s, i) => {
          const end = ends[i]
          return end ? (
            <TrendMark key={s.id} slot={slotOf(s, i)} x={x(end.date)} y={y(end.ovr)}>
              {describe ? <title>{describe(s)}</title> : null}
            </TrendMark>
          ) : null
        })}
        {labelled
          ? series.map((s, i) => {
              const end = ends[i]
              return end ? (
                <text key={s.id} className="gx-trend-label" x={x(end.date) + 10} y={labelYs[i]}>
                  {clip(s.name)}
                </text>
              ) : null
            })
          : null}
      </g>
    </svg>
  )
}
