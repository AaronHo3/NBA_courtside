import type { CardStat } from '../../components/game/PlayerCard'
import type { CandidateView, CategoryDef, PlayerView } from '../api/types'
import { categoryLabel, fmtCategoryValue, fmtNum } from './format'

/** A player's first `n` league categories that have a per-game value, as card stats. */
export function leagueCategoryStats(p: PlayerView, categories: CategoryDef[], n = 3): CardStat[] {
  return categories
    .filter((c) => p.per_game?.[c.key] !== undefined && p.per_game?.[c.key] !== null)
    .slice(0, n)
    .map((c) => ({ label: categoryLabel(c.key, categories), value: fmtCategoryValue(c.key, p.per_game[c.key]) }))
}

/** The three numbers a draft card shows: value over replacement, the slot it fills, and ADP. */
export function draftCardStats(c: CandidateView): CardStat[] {
  return [
    { label: 'Value', value: fmtNum(c.score, 2) },
    { label: 'Fills', value: c.slot ?? '—' },
    { label: 'ADP', value: fmtNum(c.adp, 1) },
  ]
}
