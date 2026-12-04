import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { MatchupPairView, SeasonOverview } from '../../api/types'
import { useSeasonStore } from '../../store/seasonStore'
import { MatchupsTab } from './MatchupsTab'

function odds(a: string, b: string, pa: number) {
  return { period: 1, manager_a: a, manager_b: b, expected_a: 5, expected_b: 3, p_win_a: pa, p_tie: 0.1, p_win_b: 0.9 - pa, cat_p_a: { PTS: 0.6 }, modal_score: [5, 3], games_a: 30, games_b: 30, notes: [] }
}
const pairs: MatchupPairView[] = [
  { period: 1, home_manager_id: 'm01', away_manager_id: 'm02', odds: odds('m01', 'm02', 0.7) },
  { period: 1, home_manager_id: 'm03', away_manager_id: 'm04', odds: odds('m03', 'm04', 0.3) },
  { period: 1, home_manager_id: 'm05', away_manager_id: null, odds: null },
]
const overview: SeasonOverview = {
  ids: { draft_revision: 1, strategy_revision: 0, league_revision: 1, last_seq: 1, snapshot_id: 'x', projection_version: 'v', seed: 1 },
  linked: true,
  league_name: 'L',
  synced_at: null,
  summary: null,
  warnings: [],
  current_period: 1,
  league_categories: [{ key: 'PTS', label: 'Points', higher_is_better: true, kind: 'counting', numerator: null, denominator: null }],
  manager_names: { m01: 'Aaron', m02: 'Yale', m03: 'Kendall', m04: 'Gale', m05: 'Ari' },
  power: [],
  movement: {},
  matchups: pairs,
  user_matchup: pairs[0],
}

describe('MatchupsTab', () => {
  beforeEach(() => useSeasonStore.setState({ overview, period: 1 }))

  it('featured jumbotron shows my side left', () => {
    render(<MatchupsTab sessionId="sess" userId="m01" />)
    const featured = screen.getByTestId('featured-matchup')
    const board = within(featured).getByRole('group', { name: /^WEEK 1: Aaron .*, Yale / })
    expect(board.className).toMatch(/gx-board--jumbotron/)
    expect(within(featured).getByRole('heading', { level: 3 }).textContent).toMatch(/Aaron.*vs.*Yale/)
  })

  it('featured jumbotron has no category rows (MatchupCard shows them) but keeps score, centre and footer', () => {
    render(<MatchupsTab sessionId="sess" userId="m01" />)
    const jumbo = screen.getByTestId('featured-matchup').querySelector('.gx-board--jumbotron') as HTMLElement
    expect(jumbo.querySelector('.gx-board-rows')).toBeNull()
    expect(jumbo.querySelectorAll('.gx-board-score')).toHaveLength(2)
    expect(jumbo.querySelector('.gx-board-sub')).toHaveTextContent('projected')
    expect(jumbo.querySelector('.gx-board-foot')).toHaveTextContent(/projected: 70% to win/)
    // tiles keep their rows
    expect(screen.getByTestId('other-matchups').querySelector('.gx-board--tile .gx-board-rows')).not.toBeNull()
  })

  it('other pairings are tiles and clicking one features it', () => {
    render(<MatchupsTab sessionId="sess" userId="m01" />)
    const grid = screen.getByTestId('other-matchups')
    expect(grid.querySelectorAll('.gx-board--tile')).toHaveLength(2)
    expect(within(grid).queryByRole('button', { name: /Aaron/ })).toBeNull()
    fireEvent.click(within(grid).getByRole('button', { name: /Kendall.*Gale/ }))
    const featured = screen.getByTestId('featured-matchup')
    expect(within(featured).getByRole('heading', { level: 3 }).textContent).toMatch(/Kendall.*vs.*Gale/)
    expect(within(featured).getByRole('group', { name: /^WEEK 1: Kendall .*, Gale / })).toBeInTheDocument()
    // my own pairing is now a tile, and one click brings it back
    fireEvent.click(within(screen.getByTestId('other-matchups')).getByRole('button', { name: /Aaron.*Yale/ }))
    expect(within(screen.getByTestId('featured-matchup')).getByRole('heading', { level: 3 }).textContent).toMatch(/Aaron.*vs.*Yale/)
    expect(screen.getByLabelText('Week')).toBeInTheDocument()
  })

  it('a bye pairing is a tile with no opponent', () => {
    render(<MatchupsTab sessionId="sess" userId="m01" />)
    const bye = within(screen.getByTestId('other-matchups')).getByRole('button', { name: /Ari.*bye/ })
    expect(bye).toBeInTheDocument()
  })

  it('can feature a bye card too', () => {
    render(<MatchupsTab sessionId="sess" userId="m01" />)
    fireEvent.click(screen.getByRole('button', { name: /Ari.*bye/ }))
    expect(screen.getByTestId('featured-matchup')).toHaveTextContent(/Bye week/)
  })
})
