import type { PlayerCardProps } from '../../components/game/PlayerCard'
import type { PlayerView } from '../api/types'

export const FANTASY_RATING_LABEL = 'Fantasy OVR'
/** How the rating is made (spec: no hidden scoring). Mirrors services/fantasy/app/engine/rating.py and DEC-39. */
export const FANTASY_RATING_HELP =
  "Per-game value in this league's categories (summed category z-scores). Players in the rosterable pool are ranked by percentile to 60–99; everyone else maps to 40–59. 60+ means rosterable here."

type CardIdentity = Pick<PlayerCardProps, 'name' | 'team' | 'espnId' | 'positions' | 'ovr' | 'ratingLabel' | 'ratingHelp' | 'preseasonOvr'>

/** The card props every fantasy surface shares: who the player is and the one Fantasy OVR rating convention. */
export function fantasyCardProps(player: PlayerView): CardIdentity {
  return {
    name: player.name,
    team: player.team,
    espnId: player.espn_id,
    positions: player.eligible_positions,
    ovr: player.ovr,
    ratingLabel: FANTASY_RATING_LABEL,
    ratingHelp: FANTASY_RATING_HELP,
    preseasonOvr: player.ovr_preseason,
  }
}
