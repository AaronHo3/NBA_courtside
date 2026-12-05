import type { CSSProperties } from 'react'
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
  /** Plays the staggered reveal (CSS only); the caller decides when, and never under reduced motion. */
  reveal?: boolean
}

/** Cards in the order given; each calls onOpen with its player id. */
export function PlayerCardGrid({ items, onOpen, selectedId, label, reveal = false }: PlayerCardGridProps) {
  return (
    <ul className={`gx-grid gx-grid--list${reveal ? ' gx-grid--reveal' : ''}`} data-testid="player-card-grid" role="list" aria-label={label}>
      {items.map((item, i) => (
        <li key={item.player.player_id} style={reveal ? ({ '--gx-i': i } as CSSProperties) : undefined}>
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
        </li>
      ))}
    </ul>
  )
}
