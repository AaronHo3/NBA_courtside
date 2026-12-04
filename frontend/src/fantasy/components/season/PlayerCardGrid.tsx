import { PlayerCard, type CardStat } from '../../../components/game/PlayerCard'
import type { PlayerView } from '../../api/types'
import { fantasyCardProps } from '../../lib/cardProps'

export interface PlayerCardItem {
  player: PlayerView
  /** "free agent", "yours" or a team name. */
  owner: string
  stats: CardStat[]
  accent?: 'upgraded' | 'dimmed'
}

/** Cards in the order given; each opens its player by id. */
export function PlayerCardGrid({ items, onOpen }: { items: PlayerCardItem[]; onOpen: (playerId: string) => void }) {
  return (
    <div className="gx-grid" data-testid="player-card-grid">
      {items.map((item) => (
        <PlayerCard key={item.player.player_id} {...fantasyCardProps(item.player)} owner={item.owner} stats={item.stats} accent={item.accent} onOpen={() => onOpen(item.player.player_id)} />
      ))}
    </div>
  )
}
