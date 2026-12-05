import { PlayerCard } from '../../../components/game/PlayerCard'
import { fantasyCardProps } from '../../lib/cardProps'
import { useDraftStore } from '../../store/draftStore'

interface TeamHandProps {
  ids: string[]
  label: string
  onOpen: (playerId: string) => void
}

/** A team's roster as a hand of mini cards, in the order given. Ids the store does not know are skipped. */
export function TeamHand({ ids, label, onOpen }: TeamHandProps) {
  const players = useDraftStore((s) => s.players)
  const known = ids.filter((id) => players[id])
  return (
    // role="list": Safari drops list semantics from an unstyled ul.
    <ul role="list" aria-label={label} className="gx-hand">
      {known.map((id) => (
        <li key={id}>
          <PlayerCard {...fantasyCardProps(players[id])} size="mini" onOpen={() => onOpen(id)} />
        </li>
      ))}
    </ul>
  )
}
