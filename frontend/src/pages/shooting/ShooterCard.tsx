import { useNavigate } from 'react-router-dom'
import { PlayerCard } from '@/components/game/PlayerCard'
import { useNbaRatings, usePlayer, useStatus } from '@/hooks/useApi'
import { nbaCardProps } from '@/lib/nbaRating'
import type { Subject } from './state'

/** Subject A's card beside the court (above it when narrow). Teams get none. */
export function ShooterCard({ subject }: { subject: Subject }) {
  const navigate = useNavigate()
  const isPlayer = subject.kind === 'player'
  const player = usePlayer(isPlayer ? subject.id : null)
  const ratings = useNbaRatings(subject.season)
  const isDemo = useStatus().data?.data.is_demo
  const bio = player.data?.data.bio
  if (!isPlayer || !bio) return null
  const stints = (player.data?.data.timeline ?? []).filter((t) => t.season === subject.season)
  const team = stints.length ? stints[stints.length - 1].team_abbreviation : null
  return (
    <div className="shrink-0 self-center md:self-start">
      <PlayerCard
        {...nbaCardProps({ player_id: subject.id, full_name: bio.full_name, team_abbreviation: team, position: bio.position }, ratings.get(subject.id), ratings.meta, isDemo)}
        size="full"
        onOpen={() => navigate(`/players/${subject.id}?season=${encodeURIComponent(subject.season)}`)}
      />
    </div>
  )
}
