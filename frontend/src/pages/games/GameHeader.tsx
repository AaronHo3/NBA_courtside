import { Scoreboard } from '@/components/game/Scoreboard'
import { Badge, Stat, TeamMark } from '@/components/ui'
import type { Game, GameCoverage, Team } from '@/lib/types'
import { gameBoardProps } from './gameBoard'

export function teamLabel(teams: Team[] | undefined, id: number): string {
  const t = teams?.find((x) => x.team_id === id)
  return t ? `${t.city} ${t.name}` : String(id)
}

function TeamSide({ teams, id }: { teams: Team[] | undefined; id: number }) {
  const t = teams?.find((x) => x.team_id === id)
  return (
    <span className="inline-flex items-center gap-1.5">
      {t && <TeamMark abbreviation={t.abbreviation} teamId={t.team_id} size={22} />}
      {teamLabel(teams, id)}
    </span>
  )
}

/** Teams, score, date and what the data layer holds for this game. */
export function GameHeader({ game, coverage, teams }: { game: Game; coverage: GameCoverage; teams: Team[] | undefined }) {
  return (
    <div className="flex flex-col gap-4">
      <Scoreboard variant="jumbotron" {...gameBoardProps(game, teams)} />
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
        <span className="inline-flex flex-wrap items-center gap-2">
          <TeamSide teams={teams} id={game.away_team_id} />
          <span className="text-ink-3">{game.neutral_site ? 'vs' : 'at'}</span>
          <TeamSide teams={teams} id={game.home_team_id} />
        </span>
        <span className="text-ink-3">{game.game_date.slice(0, 10)}</span>
        {game.neutral_site && <Badge tone="warning">Neutral site: home/away slots are arbitrary</Badge>}
        <Badge>{game.status}</Badge>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <Stat label="Play-by-play events" value={coverage.events.toLocaleString()} sub={coverage.events ? 'ingested for this game' : 'not ingested'} />
        <Stat label="Shots" value={coverage.shots.toLocaleString()} sub="shot-chart rows" />
        <Stat label="Shots mapped to events" value={coverage.mapped_shots.toLocaleString()} sub={coverage.shots ? `${Math.round((100 * coverage.mapped_shots) / coverage.shots)}% of shots` : '–'} />
        <Stat label="Evidence items" value={coverage.evidence_items.toLocaleString()} sub="clip references and more" />
      </div>
    </div>
  )
}
