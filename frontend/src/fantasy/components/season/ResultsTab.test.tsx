import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { WeekResultView, WeekResultsResponse } from '../../api/types'
import { useSeasonStore } from '../../store/seasonStore'
import { makeOverview } from '../../test/seasonFixtures'
import { ResultsTab } from './ResultsTab'

const side = (id: string, v: number, r: 'WIN' | 'LOSS', won: number) => ({ manager_id: id, values: { PTS: v }, results: { PTS: r }, cats_won: won })
const results: WeekResultView[] = [
  { period: 2, home: side('m01', 400, 'WIN', 1), away: side('m02', 380, 'LOSS', 0), winner: 'm01' } as WeekResultView,
  { period: 2, home: side('m03', 300, 'LOSS', 0), away: side('m04', 310, 'WIN', 1), winner: 'm04' } as WeekResultView,
]
const odds = { period: 2, manager_a: 'm01', manager_b: 'm02', expected_a: 5, expected_b: 3, p_win_a: 0.7, p_tie: 0.1, p_win_b: 0.2, cat_p_a: { PTS: 0.6 }, modal_score: [5, 3], games_a: 30, games_b: 30, notes: [] }
const body = {
  period: 2,
  results,
  projected: [{ period: 2, home_manager_id: 'm01', away_manager_id: 'm02', odds }],
} as unknown as WeekResultsResponse

describe('ResultsTab', () => {
  beforeEach(() =>
    useSeasonStore.setState({
      overview: makeOverview({ current_period: 2, manager_names: { m01: 'Aaron', m02: 'Yale', m03: 'Kendall', m04: 'Gale' } }),
      period: 2,
      results: body,
      resultsStatus: 'idle',
      loadResults: async () => {},
    }),
  )
  afterEach(() => window.localStorage.clear())

  it('results tiles per finished matchup', () => {
    render(<ResultsTab sessionId="s" userId="m01" />)
    expect(document.querySelectorAll('.gx-board--tile')).toHaveLength(2)
    expect(screen.getByRole('group', { name: /^WEEK 2: Aaron .*, Yale / })).toBeInTheDocument()
    expect(screen.getByLabelText('Week')).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Aaron results' })).toBeNull()
  })

  it('List view keeps the ESPN table', () => {
    render(<ResultsTab sessionId="s" userId="m01" />)
    fireEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(document.querySelectorAll('.gx-board--tile')).toHaveLength(0)
    expect(within(screen.getByRole('table', { name: 'Aaron results' })).getByText('Actual (ESPN)')).toBeInTheDocument()
  })
})
