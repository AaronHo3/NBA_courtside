import { useNavigate } from 'react-router-dom'
import { PlayerCard } from '@/components/game/PlayerCard'
import { useNbaRatings, useStatus } from '@/hooks/useApi'
import { nbaCardProps } from '@/lib/nbaRating'
import type { RankingMeta, RankingRow } from '@/lib/types'
import { formatScore } from './model'

const PODIUM_SIZE = 3

interface RankingPodiumProps {
  /** Eligible rows in rank order. */
  rows: RankingRow[]
  meta: RankingMeta
  season: string
  lens: string
}

/** The first three of the ranking as cards: rank, the lens score under it, OVR rated for the ranked season. */
export function RankingPodium({ rows, meta, season, lens }: RankingPodiumProps) {
  const navigate = useNavigate()
  const ratings = useNbaRatings(season)
  const isDemo = useStatus().data?.data.is_demo
  const top = rows.slice(0, PODIUM_SIZE)
  if (!top.length) return null
  return (
    <ol aria-label={`Top ${top.length} by ${lens}`} className="m-0 grid list-none gap-4 p-0 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
      {top.map((r) => (
        <li key={r.player_id} className="flex min-w-0 flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="display-x text-[34px] leading-none text-accent">#{r.rank ?? '–'}</span>
            <span className="text-[13px] font-semibold uppercase tracking-[0.1em] text-ink-2">
              Score <span className="display-n text-[20px] text-ink">{formatScore(r.score, meta.normalization)}</span>
            </span>
          </div>
          <PlayerCard
            {...nbaCardProps({ player_id: r.player_id, full_name: r.full_name, team_abbreviation: r.team_abbreviation, position: r.position }, ratings.get(r.player_id), ratings.meta, isDemo)}
            size="wide"
            onOpen={() => navigate(`/players/${r.player_id}?season=${encodeURIComponent(season)}`)}
          />
        </li>
      ))}
    </ol>
  )
}
