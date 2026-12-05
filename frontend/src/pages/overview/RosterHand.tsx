import { PlayerCard } from '@/components/game/PlayerCard'
import type { PlayerView } from '@/fantasy/api/types'
import { fantasyCardProps } from '@/lib/fantasyBridge'

interface RosterHandProps {
  rows: PlayerView[]
  playingToday: PlayerView[]
  slots: number
  onOpen: (p: PlayerView) => void
}

/** Highest rating first; unrated players last. */
function byOvr(a: PlayerView, b: PlayerView): number {
  return (b.ovr ?? -Infinity) - (a.ovr ?? -Infinity)
}

function Hand({ label, players, onOpen }: { label: string; players: PlayerView[]; onOpen: (p: PlayerView) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-meta font-semibold uppercase tracking-wide text-ink-3">{label}</h3>
      {/* role="list": Safari drops list semantics from an unstyled ul. */}
      <ul role="list" aria-label={label} className="m-0 flex list-none flex-wrap gap-2 p-0">
        {[...players].sort(byOvr).map((p) => (
          <li key={p.player_id}>
            <PlayerCard {...fantasyCardProps(p)} size="mini" onOpen={() => onOpen(p)} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The user's roster as mini cards: who plays today first, then everyone else. */
export function RosterHand({ rows, playingToday, slots, onOpen }: RosterHandProps) {
  const today = new Set(playingToday.map((p) => p.player_id))
  const playing = rows.filter((p) => today.has(p.player_id))
  const rest = rows.filter((p) => !today.has(p.player_id))
  return (
    <div className="flex flex-col gap-4" data-testid="roster-hand">
      {playing.length > 0 && <Hand label={`Playing today (${playing.length} / ${slots})`} players={playing} onOpen={onOpen} />}
      {rest.length > 0 && <Hand label="Rest of the roster" players={rest} onOpen={onOpen} />}
    </div>
  )
}
