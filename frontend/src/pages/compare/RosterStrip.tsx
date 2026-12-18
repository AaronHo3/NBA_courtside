import { useNavigate } from 'react-router-dom'
import { PlayerSearch } from '@/components/PlayerSearch'
import { PlayerCard } from '@/components/game/PlayerCard'
import { Button } from '@/components/ui'
import { useNbaRatings, useStatus } from '@/hooks/useApi'
import { nbaCardProps } from '@/lib/nbaRating'
import type { PlayerSearchHit } from '@/lib/types'
import { MAX_COMPARE } from '@/store/compare'
import type { ComparedPlayer } from './model'

type Props = {
  players: ComparedPlayer[]
  colors: string[]
  onAdd: (p: PlayerSearchHit) => void
  onRemove: (id: number) => void
  onClear: () => void
  overflow: number
  /** The season the comparison shows; cards are rated for it. */
  season: string
}

export function RosterStrip({ players, colors, onAdd, onRemove, onClear, overflow, season }: Props) {
  const full = players.length >= MAX_COMPARE
  const navigate = useNavigate()
  const ratings = useNbaRatings(season)
  const isDemo = useStatus().data?.data.is_demo
  return (
    <div className="mb-4 flex flex-col gap-3">
      {/* Cards carry no stats: the comparison table right below has the numbers. */}
      <ul role="list" aria-label="Players in this comparison" className="m-0 grid list-none gap-3 p-0 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
        {players.map((p, i) => (
          <li key={p.id} className="flex min-w-0 flex-col gap-1.5">
            <PlayerCard
              {...nbaCardProps({ player_id: p.id, full_name: p.name, team_abbreviation: p.team, position: p.position }, ratings.get(p.id), ratings.meta, isDemo)}
              size="wide"
              onOpen={() => navigate(`/players/${p.id}?season=${encodeURIComponent(season)}`)}
            />
            <span className="flex items-center justify-between gap-2 text-xs text-ink-3">
              <span aria-hidden className="inline-block h-2.5 w-6 rounded-full" style={{ background: colors[i] }} title="Colour on every chart" />
              <span className="sr-only">{p.name}: colour on every chart</span>
              <button type="button" aria-label={`Remove ${p.name} from comparison`} onClick={() => onRemove(p.id)} className="t-fast rounded px-1.5 py-0.5 text-ink-3 hover:bg-accent-soft hover:text-critical">Remove</button>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full max-w-xs sm:w-56">
          <PlayerSearch placeholder={full ? 'Comparison is full' : 'Add a player'} onSelect={onAdd} inputId="compare-add-player" />
        </div>
        {players.length > 0 && <Button size="sm" variant="ghost" onClick={onClear}>Clear</Button>}
      </div>
      {full && <p role="status" className="text-xs text-warning">Comparison is full ({MAX_COMPARE} players). Remove one to add another.</p>}
      {overflow > 0 && <p role="status" className="text-xs text-warning">The link carried more than {MAX_COMPARE} players; the first {MAX_COMPARE} are shown and {overflow} dropped.</p>}
    </div>
  )
}
