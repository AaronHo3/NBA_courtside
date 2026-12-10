import { useNavigate } from 'react-router-dom'
import { PlayerCard } from '@/components/game/PlayerCard'
import { useNbaRatings, useStatus } from '@/hooks/useApi'
import { nbaCardProps, type NbaCardPlayer } from '@/lib/nbaRating'
import type { Report } from '@/lib/types'
import { entryName } from './model'

/** The report's players, shortlist order first; without a shortlist, the statistical section's players. */
function reportPlayers(report: Report): NbaCardPlayer[] {
  if (report.shortlist?.entries.length) {
    return [...report.shortlist.entries]
      .sort((a, b) => a.rank - b.rank)
      .map((e) => ({ player_id: e.player_id, full_name: entryName(e), team_abbreviation: e.team_abbreviation, position: e.position }))
  }
  const stat = report.sections.find((s) => s.key === 'statistical')
  return (stat?.players ?? []).map((p) => ({ player_id: p.player_id, full_name: p.full_name }))
}

/** The players' cards on top of a report, rated for the report's season; each opens the player's profile for that season. */
export function ReportCards({ report }: { report: Report }) {
  const ratings = useNbaRatings(report.season)
  const isDemo = useStatus().data?.data.is_demo
  const navigate = useNavigate()
  const players = reportPlayers(report)
  if (!players.length) return null
  return (
    <section aria-label="Players in this report" className="mb-4 flex flex-wrap gap-2">
      {players.map((p) => (
        <PlayerCard
          key={p.player_id}
          {...nbaCardProps(p, ratings.get(p.player_id), ratings.meta, isDemo)}
          size="mini"
          onOpen={() => navigate(`/players/${p.player_id}?season=${report.season}`)}
        />
      ))}
    </section>
  )
}
