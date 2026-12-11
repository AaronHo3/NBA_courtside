import type { PlayerCardProps } from '@/components/game/PlayerCard'
import { nbaHeadshotUrl } from '@/components/ui/identity'
import type { NbaRatingMeta, NbaRatingRow } from './types'

/** NBA OVR: the analytics service's Balanced-lens rating (GET /api/analytics/ratings/nba). */
export const NBA_RATING_LABEL = 'NBA OVR'

const FALLBACK_METHOD =
  'Percentile of the Balanced lens score among players with at least 10 games and 100 minutes this regular season, mapped linearly to 40–99. A user-defined index, not an official rating.'

export function nbaRatingHelp(meta?: NbaRatingMeta): string {
  if (!meta) return FALLBACK_METHOD
  const method = meta.method || FALLBACK_METHOD
  return meta.season ? `${method} Season: ${meta.season}.` : method
}

/** Why a player has no row in loaded ratings: he did not play the rated regular season. */
export function missingSeasonText(meta: NbaRatingMeta): string {
  return meta.season ? `no ${meta.season} regular season` : 'not in the rated season'
}

export interface NbaCardPlayer {
  player_id: number
  full_name: string
  team_abbreviation?: string | null
  position?: string | null
}

/** Card props for an NBA research card. Unrated cards say why once the ratings have loaded (meta present). */
export function nbaCardProps(p: NbaCardPlayer, rating: NbaRatingRow | undefined, meta?: NbaRatingMeta, isDemo?: boolean): PlayerCardProps {
  const ovr = rating?.ovr ?? null
  const loaded = meta !== undefined
  return {
    name: p.full_name,
    team: p.team_abbreviation ?? null,
    espnId: null,
    portraitSrc: nbaHeadshotUrl(p.player_id),
    positions: p.position ? p.position.split('-').filter(Boolean) : [],
    ovr,
    ratingLabel: NBA_RATING_LABEL,
    ratingHelp: nbaRatingHelp(meta),
    // Every player with a regular-season row in the rated season gets a row, so a loaded table without him means he did not play it.
    tags: ovr === null && loaded ? [{ text: rating ? (rating.reason ?? 'not enough games') : missingSeasonText(meta) }] : [],
    demo: isDemo,
  }
}
