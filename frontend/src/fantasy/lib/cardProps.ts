import type { PlayerCardProps } from '../../components/game/PlayerCard'
import type { PlayerView } from '../api/types'

export const FANTASY_RATING_LABEL = 'Fantasy OVR'
/** How the rating is made (spec: no hidden scoring). Mirrors services/fantasy/app/engine/rating.py and DEC-39. */
export const FANTASY_RATING_HELP =
  "Per-game value in this league's categories (summed category z-scores). Players in the rosterable pool are ranked by percentile to 60–99; everyone else maps to 40–59. 60+ means rosterable here."

type CardIdentity = Pick<PlayerCardProps, 'name' | 'team' | 'espnId' | 'portraitSrc' | 'positions' | 'ovr' | 'ratingLabel' | 'ratingHelp' | 'preseasonOvr'>

const NBA_HEADSHOT = 'https://cdn.nba.com/headshots/nba/latest/1040x760/'

/** The large NBA headshot for a player with an NBA id (the field, or an `nba:<id>` copilot id); the card falls back to ESPN, then initials. */
function nbaPortrait(player: PlayerView): string | undefined {
  const id = player.nba_id ?? (/^nba:(\d+)$/.exec(player.player_id)?.[1] ?? null)
  return id != null ? `${NBA_HEADSHOT}${id}.png` : undefined
}

/** The card props every fantasy surface shares: who the player is and the one Fantasy OVR rating convention. */
export function fantasyCardProps(player: PlayerView): CardIdentity {
  return {
    name: player.name,
    team: player.team,
    espnId: player.espn_id,
    portraitSrc: nbaPortrait(player),
    positions: player.eligible_positions,
    ovr: player.ovr,
    ratingLabel: FANTASY_RATING_LABEL,
    ratingHelp: FANTASY_RATING_HELP,
    preseasonOvr: player.ovr_preseason,
  }
}

/**
 * A stand-in for a player the snapshot index does not have (an ESPN pickup with no crosswalk match,
 * or a list still loading): it shows as an unrated card under the best name we know, never vanishes.
 */
export function placeholderPlayer(playerId: string, known: Partial<PlayerView> = {}): PlayerView {
  return {
    player_id: playerId,
    name: playerId,
    team: null,
    espn_id: null,
    eligible_positions: [],
    ovr: null,
    ovr_preseason: null,
    per_game: {},
    ...known,
  } as PlayerView
}
