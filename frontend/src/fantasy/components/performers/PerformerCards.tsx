import type { CardStat } from '../../../components/game/PlayerCard'
import type { CategoryDef, PerformerRow } from '../../api/types'
import { categoryLabel, fmtNum } from '../../lib/format'
import { PlayerCardGrid } from '../season/PlayerCardGrid'

/** Over/under expectation (units per game) beyond which a card is marked upgraded or dimmed. */
export const ACCENT_THRESHOLD = 0.5

export function accentFor(row: PerformerRow): 'upgraded' | 'dimmed' | undefined {
  const over = row.over_expected_per_game
  if (over === null || over === undefined) return undefined
  if (over > ACCENT_THRESHOLD) return 'upgraded'
  if (over < -ACCENT_THRESHOLD) return 'dimmed'
  return undefined
}

/** The category with the largest positive contribution, or null when none added value. */
function topCategory(row: PerformerRow, categories: CategoryDef[]): CardStat | null {
  let best: { key: string; value: number } | null = null
  for (const [key, value] of Object.entries(row.contribution_by_category)) {
    if (value > 0 && (best === null || value > best.value)) best = { key, value }
  }
  return best ? { label: 'Top cat', value: categoryLabel(best.key, categories) } : null
}

function statsFor(row: PerformerRow, categories: CategoryDef[]): CardStat[] {
  const top = topCategory(row, categories)
  return [
    { label: 'Value/g', value: fmtNum(row.contribution_per_game, 1) },
    { label: 'GP', value: String(row.games) },
    ...(top ? [top] : []),
  ]
}

interface PerformerCardsProps {
  /** Rows already in contribution order. */
  rows: PerformerRow[]
  categories: CategoryDef[]
  owner: string
  selectedId: string | null
  onOpen: (playerId: string) => void
}

/** The team's performers as a squad of player cards, in the order given. */
export function PerformerCards({ rows, categories, owner, selectedId, onOpen }: PerformerCardsProps) {
  const items = rows.map((r) => ({ player: r.player, owner, stats: statsFor(r, categories), accent: accentFor(r) }))
  return <PlayerCardGrid items={items} onOpen={onOpen} selectedId={selectedId} label="Team performers" />
}
