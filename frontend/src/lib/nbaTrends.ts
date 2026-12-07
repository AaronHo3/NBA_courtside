import type { NbaTrendRow } from './types'
import type { TrendSeries } from '@/components/game/trends'

/** NBA listed-position groups used for NBA OVR trends (a G-F counts in both). */
export const NBA_TREND_POSITIONS = ['G', 'F', 'C'] as const

export const NBA_TREND_RATING = 'Trend OVR'

/** Mirrors rating_trend.LABEL in services/analytics/app/analytics/rating_trend.py. */
export const NBA_TREND_LABEL = 'Trend OVR — uses plus/minus in place of net rating'

export const EARLY_SEASON_NOTE =
  'Early-season moves partly reflect more players reaching 10 games. A player has no point until he has 10 games and 100 minutes.'

/** The analytics trend rows as the shared trend series (ids as strings). */
export function nbaTrendSeries(rows: NbaTrendRow[]): TrendSeries[] {
  return rows.map((r) => ({ id: String(r.player_id), name: r.name, team: r.team, positions: r.positions, points: r.points }))
}
