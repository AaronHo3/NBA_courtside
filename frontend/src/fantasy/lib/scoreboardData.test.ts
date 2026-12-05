import { describe, expect, it } from 'vitest'
import type { BriefResponse, CategoryDef, MatchupOddsView, MatchupPairView, WeekResultView } from '../api/types'
import { scoreboardForToday, scoreboardFromBrief, scoreboardFromMatchup } from './scoreboardData'

const cats: CategoryDef[] = [
  { key: 'PTS', label: 'PTS', higher_is_better: true, kind: 'counting' },
  { key: 'FG_PCT', label: 'FG%', higher_is_better: true, kind: 'ratio' },
  { key: 'TOV', label: 'TOV', higher_is_better: false, kind: 'counting' },
] as CategoryDef[]

const names = (id: string) => ({ me: 'Me', them: 'Them' })[id] ?? id

const odds: MatchupOddsView = {
  period: 7,
  manager_a: 'me',
  manager_b: 'them',
  expected_a: 5.94,
  expected_b: 2.06,
  p_win_a: 0.89,
  p_tie: 0.02,
  p_win_b: 0.09,
  cat_p_a: { PTS: 0.62, FG_PCT: 0.5, TOV: 0.45 },
  modal_score: [6, 2],
  games_a: 30,
  games_b: 30,
  notes: [],
}
const pair: MatchupPairView = { period: 7, home_manager_id: 'me', away_manager_id: 'them', odds }
const result: WeekResultView = {
  period: 7,
  winner: null,
  home: {
    manager_id: 'me',
    values: { PTS: 812, FG_PCT: 0.4634, TOV: 90 },
    results: { PTS: 'WIN', FG_PCT: 'TIE', TOV: 'LOSS' },
    cats_won: 4,
  },
  away: {
    manager_id: 'them',
    values: { PTS: 700, FG_PCT: 0.4634, TOV: 80 },
    results: { PTS: 'LOSS', FG_PCT: 'TIE', TOV: 'WIN' },
    cats_won: 3,
  },
} as WeekResultView

describe('scoreboardFromMatchup', () => {
  it('uses ESPN running score when the week has stats', () => {
    const b = scoreboardFromMatchup(pair, result, names, 'me', cats)
    expect(b.left).toEqual({ label: 'Me', score: 4 })
    expect(b.right).toEqual({ label: 'Them', score: 3 })
    expect(b.center).toBe('WEEK 7')
    expect(b.centerSub).toBeUndefined()
    expect(b.highlight).toBe('left')
    expect(b.rows?.map((r) => r.leader)).toEqual(['left', 'tie', 'right'])
    expect(b.footer).toBe('projected: 89% to win, 5.9–2.1')
  })

  it('falls back to projection labelled projected', () => {
    const empty = { ...result, home: { ...result.home, values: { PTS: null } }, away: { ...result.away!, values: { PTS: null } } }
    for (const r of [null, empty as WeekResultView]) {
      const b = scoreboardFromMatchup(pair, r, names, 'me', cats)
      expect(b.left.score).toBe('5.9')
      expect(b.right?.score).toBe('2.1')
      expect(b.centerSub).toBe('projected')
      expect(b.rows?.map((r2) => [r2.left, r2.right, r2.leader, r2.close])).toEqual([
        ['62%', '38%', 'left', false],
        ['50%', '50%', 'tie', true],
        ['45%', '55%', 'right', true],
      ])
    }
  })

  it('shows the projection when every value is zero and no category is decided yet', () => {
    const zeroSide = (id: string) => ({ manager_id: id, values: { PTS: 0, FG_PCT: 0, TOV: 0 }, results: { PTS: null, FG_PCT: null, TOV: null }, cats_won: 0 })
    const zeroed = { ...result, home: zeroSide('me'), away: zeroSide('them') } as unknown as WeekResultView
    const b = scoreboardFromMatchup(pair, zeroed, names, 'me', cats)
    expect(b.left.score).toBe('5.9')
    expect(b.centerSub).toBe('projected')
  })

  it('shows fractional cats_won (tie credit) as a one-decimal score', () => {
    const tied = { ...result, home: { ...result.home, cats_won: 3.5 }, away: { ...result.away!, cats_won: 3.5 } } as WeekResultView
    const b = scoreboardFromMatchup(pair, tied, names, 'me', cats)
    expect(String(b.left.score)).toBe('3.5')
    expect(String(b.right?.score)).toBe('3.5')
    expect(String(scoreboardFromMatchup(pair, result, names, 'me', cats).left.score)).toBe('4')
  })

  it('user is always left even when away', () => {
    const away: MatchupPairView = { ...pair, home_manager_id: 'them', away_manager_id: 'me', odds: { ...odds, manager_a: 'them', manager_b: 'me', expected_a: 2.06, expected_b: 5.94, p_win_a: 0.09, p_win_b: 0.89, cat_p_a: { PTS: 0.38 } } }
    const b = scoreboardFromMatchup(away, null, names, 'me', cats)
    expect(b.left).toEqual({ label: 'Me', score: '5.9' })
    expect(b.right?.label).toBe('Them')
    expect(b.highlight).toBe('left')
    expect(b.rows?.[0]).toMatchObject({ left: '62%', right: '38%', leader: 'left' })
    expect(b.footer).toBe('projected: 89% to win, 5.9–2.1')
    const losing = scoreboardFromMatchup({ ...pair, odds: { ...odds, p_win_a: 0.1, p_win_b: 0.85 } }, null, names, 'me', cats)
    expect(losing.footer).toBe('projected: 85% to lose, 5.9–2.1')
  })

  it('user in neither side keeps home left with no highlight', () => {
    const b = scoreboardFromMatchup(pair, null, names, 'other', cats)
    expect(b.left.label).toBe('Me')
    expect(b.highlight).toBeNull()
  })

  it('bye is its own board: no score digit, no projection, no footer', () => {
    const bye: MatchupPairView = { period: 7, home_manager_id: 'me', away_manager_id: null, odds: null }
    // a finished bye week: ESPN has values for the user but no decided categories
    const finished = { period: 7, winner: null, home: { manager_id: 'me', values: { PTS: 700 }, results: { PTS: null }, cats_won: 0 }, away: null } as unknown as WeekResultView
    for (const r of [null, finished]) {
      const b = scoreboardFromMatchup(bye, r, names, 'me', cats)
      expect(b.right).toBeNull()
      expect(b.left).toEqual({ label: 'Me', score: null })
      expect(b.centerSub).toBe('bye week')
      expect(b.rows).toBeUndefined()
      expect(b.footer).toBeUndefined()
    }
  })

  it('picks result sides by manager id, not home/away order', () => {
    const flipped = { ...result, home: result.away!, away: result.home } as WeekResultView
    const b = scoreboardFromMatchup(pair, flipped, names, 'me', cats)
    expect(b.left).toEqual({ label: 'Me', score: 4 })
    expect(b.right).toEqual({ label: 'Them', score: 3 })
    expect(b.rows?.[0]).toMatchObject({ left: '812', right: '700', leader: 'left' })
  })

  it('ratio cats formatted .xxx', () => {
    const b = scoreboardFromMatchup(pair, result, names, 'me', cats)
    expect(b.rows?.[1]).toMatchObject({ label: 'FG%', left: '.463', right: '.463' })
    expect(b.rows?.[0]).toMatchObject({ left: '812', right: '700' })
  })
})

describe('scoreboardFromBrief', () => {
  it('maps leader me/them/tie and close', () => {
    const brief = {
      period: 7,
      opponent: 'Them',
      record: [3, 1, 0],
      categories: [
        { key: 'PTS', label: 'PTS', mine: 812, theirs: 700, leader: 'me', close: false },
        { key: 'FG_PCT', label: 'FG%', mine: 0.45, theirs: 0.46, leader: 'them', close: true },
        { key: 'TOV', label: 'TOV', mine: 5, theirs: 5, leader: 'tie', close: false },
      ],
    } as unknown as BriefResponse
    const b = scoreboardFromBrief(brief, 'Me')
    expect(b.left).toEqual({ label: 'Me', score: 1 })
    expect(b.right).toEqual({ label: 'Them', score: 1 })
    expect(b.center).toBe('WEEK 7')
    expect(b.highlight).toBe('left')
    expect(b.rows).toEqual([
      { key: 'PTS', label: 'PTS', left: '812', right: '700', leader: 'left', close: false },
      { key: 'FG_PCT', label: 'FG%', left: '.450', right: '.460', leader: 'right', close: true },
      { key: 'TOV', label: 'TOV', left: '5', right: '5', leader: 'tie', close: false },
    ])
  })
})

describe('scoreboardForToday', () => {
  const live = { period: 7, opponent: 'Them', record: [1, 0, 0], categories: [{ key: 'PTS', label: 'PTS', mine: 10, theirs: 5, leader: 'me', close: false }] } as unknown as BriefResponse
  const early = { period: 7, opponent: 'Them', record: null, categories: [] } as unknown as BriefResponse

  it('uses the brief once the week has category comparisons', () => {
    expect(scoreboardForToday(live, 'Me', pair, names, 'me', cats)?.left).toEqual({ label: 'Me', score: 1 })
  })

  it('shows the projection, labelled projected, before the week has stats', () => {
    const b = scoreboardForToday(early, 'Me', pair, names, 'me', cats)
    expect(b?.centerSub).toBe('projected')
    expect(b?.left).toEqual({ label: 'Me', score: '5.9' })
    expect(b?.right).toEqual({ label: 'Them', score: '2.1' })
    expect(b?.rows).toHaveLength(3)
  })

  it('has no board (and so never says bye) when there is no matchup at all', () => {
    expect(scoreboardForToday(early, 'Me', null, names, 'me', cats)).toBeNull()
  })

  it('keeps the simulated odds as a footer under the live score', () => {
    expect(scoreboardForToday(live, 'Me', pair, names, 'me', cats)?.footer).toBe(scoreboardFromMatchup(pair, null, names, 'me', cats).footer)
    expect(scoreboardForToday(live, 'Me', pair, names, 'me', cats)?.footer).toBeTruthy()
    expect(scoreboardForToday(live, 'Me', { ...pair, odds: null }, names, 'me', cats)?.footer).toBeUndefined()
  })
})
