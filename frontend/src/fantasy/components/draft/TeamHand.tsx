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

/** "Added after the draft: A, B (wk 3)", naming each player on `ids` that was not drafted; null when none. */
export function addedLine(ids: string[], drafted: string[], nameOf: (id: string) => string, weekOf: (id: string) => number | null): string | null {
  const draftedSet = new Set(drafted)
  const added = ids.filter((id) => !draftedSet.has(id))
  if (added.length === 0) return null
  const named = added.map((id) => {
    const week = weekOf(id)
    return week === null ? nameOf(id) : `${nameOf(id)} (wk ${week})`
  })
  return `Added after the draft: ${named.join(', ')}`
}
