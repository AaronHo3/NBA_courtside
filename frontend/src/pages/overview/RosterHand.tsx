import { PlayerCard } from '@/components/game/PlayerCard'
import type { PlayerView } from '@/fantasy/api/types'
import { fantasyCardProps } from '@/lib/fantasyBridge'

export type RosterView = 'cards' | 'list'

interface RosterHandProps {
  rows: PlayerView[]
  playingToday: PlayerView[]
  slots: number
  onOpen: (p: PlayerView) => void
  /** Large art cards (the default) or one compact row per player. */
  view?: RosterView
}

/** Highest rating first; unrated players last. */
function byOvr(a: PlayerView, b: PlayerView): number {
  return (b.ovr ?? -Infinity) - (a.ovr ?? -Infinity)
}

function Hand({ label, players, onOpen, view }: { label: string; players: PlayerView[]; onOpen: (p: PlayerView) => void; view: RosterView }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-meta font-semibold uppercase tracking-[0.12em] text-ink-3">{label}</h3>
      {/* role="list": Safari drops list semantics from an unstyled ul. */}
      <ul role="list" aria-label={label} className={view === 'cards' ? 'gx-deck m-0 list-none p-0' : 'm-0 grid list-none gap-2 p-0 md:grid-cols-2'}>
        {[...players].sort(byOvr).map((p) => (
          <li key={p.player_id} className="min-w-0">
            <PlayerCard {...fantasyCardProps(p)} size={view === 'cards' ? 'full' : 'row'} onOpen={() => onOpen(p)} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The user's roster as cards: who plays today first, then everyone else. */
export function RosterHand({ rows, playingToday, slots, onOpen, view = 'cards' }: RosterHandProps) {
  const today = new Set(playingToday.map((p) => p.player_id))
  const playing = rows.filter((p) => today.has(p.player_id))
  const rest = rows.filter((p) => !today.has(p.player_id))
  return (
    <div className="flex flex-col gap-6" data-testid="roster-hand">
      {playing.length > 0 && <Hand label={`Playing today (${playing.length} / ${slots})`} players={playing} onOpen={onOpen} view={view} />}
      {rest.length > 0 && <Hand label="Rest of the roster" players={rest} onOpen={onOpen} view={view} />}
    </div>
  )
}
