import { PlayerCard } from '../../../components/game/PlayerCard'
import { fantasyCardProps, placeholderPlayer } from '../../lib/cardProps'
import { useDraftStore } from '../../store/draftStore'

interface TeamHandProps {
  ids: string[]
  label: string
  onOpen: (playerId: string) => void
}

/** A team's roster as a hand of mini cards, in the order given. Ids the store does not know get an unrated card. */
export function TeamHand({ ids, label, onOpen }: TeamHandProps) {
  const players = useDraftStore((s) => s.players)
  const loading = useDraftStore((s) => s.playersStatus === 'loading')
  if (loading) return <p className="muted">Loading players…</p>
  return (
    // role="list": Safari drops list semantics from an unstyled ul.
    <ul role="list" aria-label={label} className="gx-hand">
      {ids.map((id) => (
        <li key={id}>
          <PlayerCard {...fantasyCardProps(players[id] ?? placeholderPlayer(id))} size="mini" onOpen={() => onOpen(id)} />
        </li>
      ))}
    </ul>
  )
}
