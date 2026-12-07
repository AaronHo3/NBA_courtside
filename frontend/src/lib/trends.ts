/**
 * OVR trend views shared by the research (NBA OVR) and fantasy (Fantasy OVR) Trends pages.
 * Pure functions over per-date series: window changes, movers, position rank and the table rows.
 * Windows count back from the latest date in the data, never from the clock (spec: OVR trends).
 */
import { tierFor, type TierName } from '../components/game/tiers'

export type TrendWindow = '7d' | '30d' | 'season'

export const TREND_WINDOWS: ReadonlyArray<{ id: TrendWindow; label: string }> = [
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'season', label: 'Season' },
]

const WINDOW_DAYS: Record<Exclude<TrendWindow, 'season'>, number> = { '7d': 7, '30d': 30 }

export interface TrendPoint {
  date: string // ISO yyyy-mm-dd
  ovr: number
}

export interface TrendSeries {
  id: string
  name: string
  team: string | null
  positions: string[]
  points: TrendPoint[]
}

export interface Change {
  from: number
  to: number
  delta: number
}

export interface Rank {
  rank: number
  of: number
}

export interface Mover {
  series: TrendSeries
  delta: number
  to: number
}

export interface TrendRow {
  series: TrendSeries
  ovr: number
  tier: TierName | null
  change: Change | 'new'
  rankAll: Rank
  rankPos: Rank | null
  posLabel: string | null
}

/** The window's start date (ISO), or null for the whole season. */
export function windowStart(w: TrendWindow, latestDate: string): string | null {
  if (w === 'season') return null
  const d = new Date(`${latestDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - WINDOW_DAYS[w])
  return d.toISOString().slice(0, 10)
}

function latestOvr(s: TrendSeries, latestDate: string): number | null {
  const last = s.points[s.points.length - 1]
  return last && last.date === latestDate ? last.ovr : null
}

/**
 * Change over the window: latest value minus the value at the last point on or before the window
 * start. 'new' when the player has no point by then; null when he has no point on the latest date.
 */
export function windowChange(s: TrendSeries, w: TrendWindow, latestDate: string): Change | 'new' | null {
  const to = latestOvr(s, latestDate)
  if (to === null) return null
  const start = windowStart(w, latestDate)
  const base = start === null ? s.points[0] : [...s.points].reverse().find((p) => p.date <= start)
  if (!base) return 'new'
  return { from: base.ovr, to, delta: to - base.ovr }
}

export function ordinal(n: number): string {
  const teen = n % 100
  if (teen >= 11 && teen <= 13) return `${n}th`
  const suffix = ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'
  return `${n}${suffix}`
}

export function rankLabel(r: Rank, position: string | null): string {
  return `${ordinal(r.rank)} of ${r.of}${position ? ` ${position}` : ''}`
}

function inPosition(s: TrendSeries, position: string | null): boolean {
  return position === null || s.positions.includes(position)
}

/** Ranks of everyone with a point on the latest date in the position (null = everyone); ties share the better rank. */
export function rankMap(all: TrendSeries[], position: string | null, latestDate: string): Map<string, Rank> {
  const rated: Array<{ id: string; ovr: number }> = []
  for (const s of all) {
    const ovr = latestOvr(s, latestDate)
    if (ovr !== null && inPosition(s, position)) rated.push({ id: s.id, ovr })
  }
  rated.sort((a, b) => b.ovr - a.ovr)
  const out = new Map<string, Rank>()
  rated.forEach((p, i) => {
    const rank = i > 0 && rated[i - 1].ovr === p.ovr ? (out.get(rated[i - 1].id) as Rank).rank : i + 1
    out.set(p.id, { rank, of: rated.length })
  })
  return out
}

export function positionRank(all: TrendSeries[], id: string, position: string | null, latestDate: string): Rank | null {
  return rankMap(all, position, latestDate).get(id) ?? null
}

function byMove(a: Mover, b: Mover): number {
  return Math.abs(b.delta) - Math.abs(a.delta) || b.to - a.to || a.series.name.localeCompare(b.series.name)
}

/** Biggest risers and fallers over the window; zero moves and 'new' players are left out. */
export function movers(
  all: TrendSeries[],
  w: TrendWindow,
  latestDate: string,
  position: string | null,
  n = 5,
): { risers: Mover[]; fallers: Mover[] } {
  const moves: Mover[] = []
  for (const s of all) {
    if (!inPosition(s, position)) continue
    const c = windowChange(s, w, latestDate)
    if (c === null || c === 'new' || c.delta === 0) continue
    moves.push({ series: s, delta: c.delta, to: c.to })
  }
  return {
    risers: moves.filter((m) => m.delta > 0).sort(byMove).slice(0, n),
    fallers: moves.filter((m) => m.delta < 0).sort(byMove).slice(0, n),
  }
}

/** Every player with a point on the latest date (in the position, if given), highest OVR first. */
export function tableRows(all: TrendSeries[], w: TrendWindow, latestDate: string, position: string | null): TrendRow[] {
  const rows: TrendRow[] = []
  const overall = rankMap(all, null, latestDate)
  const byPos = new Map<string, Map<string, Rank>>()
  const posRanks = (p: string) => byPos.get(p) ?? byPos.set(p, rankMap(all, p, latestDate)).get(p)!
  for (const s of all) {
    if (!inPosition(s, position)) continue
    const change = windowChange(s, w, latestDate)
    if (change === null) continue
    const posLabel = position ?? s.positions[0] ?? null
    rows.push({
      series: s,
      ovr: change === 'new' ? (latestOvr(s, latestDate) as number) : change.to,
      tier: null,
      change,
      rankAll: overall.get(s.id) as Rank,
      rankPos: posLabel ? (posRanks(posLabel).get(s.id) ?? null) : null,
      posLabel,
    })
  }
  return rows
    .map((r) => ({ ...r, tier: tierFor(r.ovr) }))
    .sort((a, b) => b.ovr - a.ovr || a.series.name.localeCompare(b.series.name))
}
