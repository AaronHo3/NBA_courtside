import { describe, expect, it } from 'vitest'
import type { CategoryDef } from '../api/types'
import { makePlayer } from '../test/seasonFixtures'
import { leagueCategoryStats } from './cardStats'
import { fmtCategoryValue } from './format'

const cats = [
  { key: 'PTS', label: 'Points', higher_is_better: true, kind: 'counting' },
  { key: 'REB', label: 'Rebounds', higher_is_better: true, kind: 'counting' },
  { key: 'AST', label: 'Assists', higher_is_better: true, kind: 'counting' },
  { key: 'FG_PCT', label: 'FG%', higher_is_better: true, kind: 'ratio' },
  { key: 'STL', label: 'Steals', higher_is_better: true, kind: 'counting' },
] as CategoryDef[]

describe('leagueCategoryStats', () => {
  it('takes the first three league categories that have a value', () => {
    const p = { ...makePlayer('p', 'P'), per_game: { PTS: 20, REB: null, AST: 5, FG_PCT: 0.512, STL: 1 } } as unknown as Parameters<typeof leagueCategoryStats>[0]
    const stats = leagueCategoryStats(p, cats)
    expect(stats.map((s) => s.label)).toEqual(['Points', 'Assists', 'FG%'])
    expect(stats[2].value).toBe(fmtCategoryValue('FG_PCT', 0.512))
  })
})
