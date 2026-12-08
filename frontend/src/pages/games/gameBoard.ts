import type { ScoreboardProps } from '@/components/game/Scoreboard'
import type { Game, Team } from '@/lib/types'

export type GameBoard = Pick<ScoreboardProps, 'left' | 'right' | 'center' | 'centerSub'>

function abbr(teams: Team[] | undefined, id: number): string {
  return teams?.find((t) => t.team_id === id)?.abbreviation ?? String(id)
}

/** "Nov 5" from the game date (UTC, so the day never shifts with the browser's time zone). */
function shortDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** Scoreboard sides for a game: away on the left, home on the right; '–' for both scores until both exist. */
export function gameBoardProps(game: Game, teams: Team[] | undefined): GameBoard {
  const scored = game.home_score !== null && game.away_score !== null
  return {
    left: { label: abbr(teams, game.away_team_id), score: scored ? game.away_score : '–' },
    right: { label: abbr(teams, game.home_team_id), score: scored ? game.home_score : '–' },
    center: shortDate(game.game_date),
    centerSub: scored ? (game.neutral_site ? 'Final · Neutral site' : 'Final') : game.neutral_site ? 'Neutral site' : capitalise(game.status),
  }
}
