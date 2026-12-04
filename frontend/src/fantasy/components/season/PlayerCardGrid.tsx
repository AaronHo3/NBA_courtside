import { PlayerCard, type CardStat, type CardTag } from '../../../components/game/PlayerCard'
import type { PlayerView } from '../../api/types'
import { fantasyCardProps } from '../../lib/cardProps'

export interface PlayerCardItem {
  player: PlayerView
  /** "free agent", "yours" or a team name. */
  owner: string
  stats: CardStat[]
  accent?: 'upgraded' | 'dimmed'
  tags?: CardTag[]
  /** Greyed out; give it a tag that says why. */
  faded?: boolean
}

interface PlayerCardGridProps {
  items: PlayerCardItem[]
  onOpen: (playerId: string) => void
  /** Marks one card as selected (aria-pressed); omit when the grid has no selection. */
  selectedId?: string | null
  label?: string
}

/** Cards in the order given; each calls onOpen with its player id. */
export function PlayerCardGrid({ items, onOpen, selectedId, label }: PlayerCardGridProps) {
  return (
    <div className="gx-grid" data-testid="player-card-grid" role="list" aria-label={label}>
      {items.map((item) => (
        <div role="listitem" key={item.player.player_id} style={{ display: 'contents' }}>
          <PlayerCard
            {...fantasyCardProps(item.player)}
            owner={item.owner}
            stats={item.stats}
            accent={item.accent}
            tags={item.tags}
            faded={item.faded}
            selected={selectedId === undefined ? undefined : selectedId === item.player.player_id}
            onOpen={() => onOpen(item.player.player_id)}
          />
        </div>
      ))}
    </div>
  )
}
