import type { CardStat } from '../../components/game/PlayerCard'
import type { CategoryDef, PlayerView } from '../api/types'
import { categoryLabel, fmtCategoryValue } from './format'

/** A player's first `n` league categories that have a per-game value, as card stats. */
export function leagueCategoryStats(p: PlayerView, categories: CategoryDef[], n = 3): CardStat[] {
  return categories
    .filter((c) => p.per_game?.[c.key] !== undefined && p.per_game?.[c.key] !== null)
    .slice(0, n)
    .map((c) => ({ label: categoryLabel(c.key, categories), value: fmtCategoryValue(c.key, p.per_game[c.key]) }))
}
