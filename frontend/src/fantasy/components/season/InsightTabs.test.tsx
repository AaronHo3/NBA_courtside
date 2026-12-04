import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClient } from '../../api/client'
import type { BriefResponse, PuntScenarioView, ScheduleResponse, SeasonCompareResponse, SeasonPuntResponse } from '../../api/types'
import { useDraftStore } from '../../store/draftStore'
import { useSeasonStore } from '../../store/seasonStore'
import { makeOverview, makePlayer } from '../../test/seasonFixtures'
import { CompareTab } from './CompareTab'
import { PuntTab } from './PuntTab'
import { ScheduleTab } from './ScheduleTab'
import { TodayTab } from './TodayTab'

const IDS = makeOverview().ids
const NEEDS = { ranks: { PTS: 1, BLK: 3 }, n_teams: 3, weak: ['BLK'], strong: ['PTS'], weights: { PTS: 0.5, BLK: 1.5 } }
const client = (over: Partial<ApiClient>) => over as unknown as ApiClient

const brief: BriefResponse = {
  ids: IDS,
  date: '2026-12-03',
  period: 7,
  opponent_id: 'm02',
  opponent: 'Rivals',
  record: [1, 1, 0],
  categories: [
    { key: 'PTS', label: 'Points', mine: 400, theirs: 360, leader: 'me', close: false },
    { key: 'BLK', label: 'Blocks', mine: 20, theirs: 21, leader: 'them', close: true },
  ],
  playing_today: [makePlayer('p1', 'Tyrese Maxey')],
  slots: 10,
  injured: [makePlayer('p2', 'Kawhi Leonard')],
  alerts: [
    { kind: 'returned', player: makePlayer('p3', 'Aday Mara', 'OKC'), owner_id: null, mine: false, message: 'Aday Mara (free agent) is back after 12 days without a game (played 2026-12-02).', last_game: '2026-12-02', days_out: 12 },
  ],
  pickups: [{ add: makePlayer('p4', 'Jalen Smith', 'CHI'), drop: makePlayer('p5', 'Ivica Zubac', 'IND'), need_gain: 2.48 }],
  headline: 'Week 7 vs Rivals: tied 1-1',
  lines: ['Leading Points; trailing Blocks.', '1 of your players play today (10 slots).'],
}

function scenario(punt: string | null, win: number, plan = win): PuntScenarioView {
  return { punt, swaps: punt ? [] : [{ add: makePlayer('p4', 'Jalen Smith'), drop: makePlayer('p3', 'Aday Mara'), gain: 0.04 }], win_prob: win, plan_win_prob: plan, expected_cats: 5, cat_win_prob: { PTS: 0.8, BLK: 0.4 }, delta_vs_baseline: win - 0.64 }
}

describe('season insight tabs', () => {
  beforeEach(() => {
    window.location.hash = '#/season'
    useSeasonStore.setState({ overview: makeOverview({ current_period: 7, manager_names: { m01: 'Aaron', m02: 'Rivals' } }) })
    useDraftStore.setState({ snapshotId: 'snap', drawerPlayerId: null })
  })

  it('today shows a scoreboard with the opponent', async () => {
    render(<TodayTab sessionId="s" userId="m01" client={client({ seasonBrief: vi.fn().mockResolvedValue(brief) })} />)
    expect(await screen.findByText('Week 7 vs Rivals: tied 1-1')).toBeInTheDocument()
    expect(screen.getAllByText('Aaron').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Rivals').length).toBeGreaterThan(0)
    expect(screen.getAllByText('WEEK 7').length).toBeGreaterThan(0)
    expect(screen.getAllByText('close').length).toBeGreaterThan(0)
  })

  it('alerts are in the ticker', async () => {
    render(<TodayTab sessionId="s" userId="m01" client={client({ seasonBrief: vi.fn().mockResolvedValue(brief) })} />)
    await screen.findByText('Week 7 vs Rivals: tied 1-1')
    const back = screen.getByRole('button', { name: /BACK/ })
    expect(back).toHaveTextContent('Aday Mara (free agent) is back')
    fireEvent.click(back)
    expect(useDraftStore.getState().drawerPlayerId).toBe('p3')
    fireEvent.click(screen.getByRole('button', { name: /Kawhi Leonard · BOS/ }))
    expect(useDraftStore.getState().drawerPlayerId).toBe('p2')
  })

  it('pickup add card opens the drawer and compare still links', async () => {
    render(<TodayTab sessionId="s" userId="m01" client={client({ seasonBrief: vi.fn().mockResolvedValue(brief) })} />)
    await screen.findByText('Week 7 vs Rivals: tied 1-1')
    expect(screen.getByText('+2.48 need')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Jalen Smith/ }))
    expect(useDraftStore.getState().drawerPlayerId).toBe('p4')
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }))
    expect(window.location.hash).toContain('tab=compare')
    expect(window.location.hash).toContain('a=p4')
    expect(window.location.hash).toContain('b=p5')
  })

  it('today shows the projection, labelled projected, before the week has stats', async () => {
    const odds = { period: 7, manager_a: 'm01', manager_b: 'm02', expected_a: 5.2, expected_b: 3.8, p_win_a: 0.7, p_tie: 0.02, p_win_b: 0.28, cat_p_a: { PTS: 0.6 }, modal_score: [5, 4], games_a: 30, games_b: 30, notes: [] }
    useSeasonStore.setState({ overview: makeOverview({ current_period: 7, manager_names: { m01: 'Aaron', m02: 'Rivals' }, user_matchup: { period: 7, home_manager_id: 'm01', away_manager_id: 'm02', odds } }) })
    const early = { ...brief, record: null, categories: [] }
    render(<TodayTab sessionId="s" userId="m01" client={client({ seasonBrief: vi.fn().mockResolvedValue(early) })} />)
    await screen.findByText('Week 7 vs Rivals: tied 1-1')
    expect(screen.getByText('projected')).toBeInTheDocument()
    expect(screen.getByText('5.2')).toBeInTheDocument()
    expect(screen.getByText('3.8')).toBeInTheDocument()
    expect(screen.queryByText('0')).not.toBeInTheDocument()
  })

  it('today with no matchup at all shows no board and never says bye', async () => {
    const early = { ...brief, opponent: null, opponent_id: null, record: null, categories: [] }
    render(<TodayTab sessionId="s" userId="m01" client={client({ seasonBrief: vi.fn().mockResolvedValue(early) })} />)
    await screen.findByText('Week 7 vs Rivals: tied 1-1')
    expect(screen.getByText('No matchup this week.')).toBeInTheDocument()
    expect(screen.queryByText(/bye/i)).not.toBeInTheDocument()
  })

  it('today says "No alerts" when there are no alerts or injuries', async () => {
    render(<TodayTab sessionId="s" userId="m01" client={client({ seasonBrief: vi.fn().mockResolvedValue({ ...brief, alerts: [], injured: [] }) })} />)
    expect(await screen.findByText('No alerts or injuries today.')).toBeInTheDocument()
  })

  it('injured ticker keeps players with a non-injury alert and drops a missing team', async () => {
    const injured = { ...makePlayer('p3', 'Aday Mara'), team: null, injury_status: 'OUT' }
    render(<TodayTab sessionId="s" userId="m01" client={client({ seasonBrief: vi.fn().mockResolvedValue({ ...brief, injured: [injured] }) })} />)
    await screen.findByText('Week 7 vs Rivals: tied 1-1')
    const item = screen.getByRole('button', { name: /^OUT/ })
    expect(item.textContent).toContain('Aday Mara')
    expect(item.textContent).not.toMatch(/·\s*$/)
  })

  it('Today says so when the brief fails', async () => {
    render(<TodayTab sessionId="s" client={client({ seasonBrief: vi.fn().mockRejectedValue(new Error('boom')) })} />)
    expect(await screen.findByText('boom')).toBeInTheDocument()
  })

  it('Compare asks for two players, then shows the verdict and the need-weighted values', async () => {
    const cmp: SeasonCompareResponse = {
      ids: IDS,
      keys: ['PTS', 'BLK'],
      needs: NEEDS,
      players: [
        { player: makePlayer('p3', 'Aday Mara', 'OKC'), owner_id: 'm01', on_ir: false, injury_status: null, percent_owned: 26, z: { PTS: -0.9, BLK: 2.3 }, value: 1.4, need_value: 3, preseason_value: -7.6, season: null, last5: null, minutes: null, rate_games: 17, rate_weight: 0.68 },
        { player: makePlayer('p6', 'Jalen Suggs', 'ORL'), owner_id: null, on_ir: false, injury_status: null, percent_owned: 20, z: { PTS: -0.7, BLK: 0 }, value: -0.7, need_value: -0.35, preseason_value: 2.8, season: null, last5: null, minutes: null, rate_games: null, rate_weight: null },
      ],
      delta: { PTS: -0.2, BLK: 2.3 },
      value_delta: 2.1,
      need_delta: 3.35,
      verdict: 'Aday Mara helps your team more than Jalen Suggs: 3.35 need-weighted value a game, mostly in BLK.',
    }
    const seasonCompare = vi.fn().mockResolvedValue(cmp)
    const { rerender } = render(<CompareTab sessionId="s" client={client({ seasonCompare })} />)
    expect(screen.getByText('Pick two players')).toBeInTheDocument()
    act(() => {
      window.location.hash = '#/season?tab=compare&a=p3&b=p6'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    rerender(<CompareTab sessionId="s" client={client({ seasonCompare })} />)
    expect(await screen.findByTestId('compare-verdict')).toHaveTextContent('helps your team more')
    expect(seasonCompare).toHaveBeenCalledWith('s', 'p3', 'p6')
    const byCat = screen.getByRole('table', { name: 'By category' })
    expect(within(byCat).getByText('need')).toBeInTheDocument()
    expect(screen.getAllByText(/free agent/).length).toBeGreaterThan(0)
  })

  it('compare renders two cards and bars', async () => {
    const cmp: SeasonCompareResponse = {
      ids: IDS,
      keys: ['PTS', 'BLK'],
      needs: NEEDS,
      players: [
        { player: makePlayer('p3', 'Aday Mara', 'OKC'), owner_id: 'm01', on_ir: false, injury_status: null, percent_owned: 26, z: { PTS: -0.9, BLK: 2.3 }, value: 1.4, need_value: 3, preseason_value: -7.6, season: null, last5: null, minutes: null, rate_games: 17, rate_weight: 0.68 },
        { player: makePlayer('p6', 'Jalen Suggs', 'ORL'), owner_id: null, on_ir: false, injury_status: null, percent_owned: 20, z: { PTS: -0.7, BLK: 0 }, value: -0.7, need_value: -0.35, preseason_value: 2.8, season: null, last5: null, minutes: null, rate_games: null, rate_weight: null },
      ],
      delta: { PTS: -0.2, BLK: 2.3 },
      value_delta: 2.1,
      need_delta: 3.35,
      verdict: 'Aday Mara helps more.',
    }
    window.location.hash = '#/season?tab=compare&a=p3&b=p6'
    render(<CompareTab sessionId="s" client={client({ seasonCompare: vi.fn().mockResolvedValue(cmp) })} />)
    await screen.findByTestId('compare-verdict')
    expect(screen.getByRole('button', { name: /^Aday Mara, Fantasy OVR/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Jalen Suggs, Fantasy OVR/ })).toBeInTheDocument()
    expect(screen.getByText('VS')).toBeInTheDocument()
    // BLK weight 1.5: Mara 2.3 * 1.5 = 3.45 fills the track; Suggs 0 is empty. Mara leads.
    const a = screen.getByTestId('vs-bar-BLK-a') as HTMLElement
    const b = screen.getByTestId('vs-bar-BLK-b') as HTMLElement
    expect(a.style.width).toBe('100%')
    expect(b.style.width).toBe('0%')
    expect(a).toHaveClass('gx-lead')
    expect(b).toHaveClass('gx-trail')
    // PTS weight 0.5: -0.45 vs -0.35, Suggs leads
    expect(screen.getByTestId('vs-bar-PTS-b')).toHaveClass('gx-lead')
    expect(screen.getByTestId('vs-row-BLK')).toHaveAccessibleName(/Aday Mara.*Jalen Suggs/)
  })

  it('Compare searches players and puts the pick in the URL', async () => {
    const players = vi.fn().mockResolvedValue([makePlayer('p9', 'Wendell Carter Jr.', 'ORL')])
    render(<CompareTab sessionId="s" client={client({ players, seasonCompare: vi.fn() })} />)
    fireEvent.change(screen.getByLabelText('Player A'), { target: { value: 'wend' } })
    fireEvent.click(await screen.findByRole('button', { name: /Wendell Carter Jr\./ }))
    expect(players).toHaveBeenCalledWith('snap', { q: 'wend', limit: 8, sessionId: 's' })
    expect(window.location.hash).toContain('a=p9')
  })

  it('Schedule defaults to the playoffs and asks for a week range when the span changes', async () => {
    const s: ScheduleResponse = {
      ids: IDS,
      label: 'Fantasy playoffs (weeks 20–22)',
      periods: [20, 21, 22].map((p) => ({ period: p, start: `p${p}s`, end: `p${p}e` })),
      teams: [{ team: 'DAL', games: [4, 4, 4], total: 12 }, { team: 'CLE', games: [4, 3, 2], total: 9 }],
      mine: [{ player: makePlayer('p1', 'Tyrese Maxey', 'PHI'), owner_id: 'm01', games: [4, 3, 4], total: 11, value: 7.4, weighted: 81 }],
      free_agents: [],
      notes: [],
    }
    const seasonSchedule = vi.fn().mockResolvedValue(s)
    render(<ScheduleTab sessionId="s" client={client({ seasonSchedule })} />)
    expect(await screen.findByText('Fantasy playoffs (weeks 20–22)')).toBeInTheDocument()
    expect(seasonSchedule).toHaveBeenLastCalledWith('s', { start: null, end: null })
    expect(within(screen.getByRole('table', { name: 'Your players' })).getByText('11')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('schedule-span-next3'))
    await waitFor(() => expect(seasonSchedule).toHaveBeenLastCalledWith('s', { start: 8, end: 10 }))
  })

  it('schedule pips have accessible counts', async () => {
    const s: ScheduleResponse = {
      ids: IDS,
      label: 'This week',
      periods: [{ period: 7, start: 'a', end: 'b' }],
      teams: [{ team: 'DAL', games: [4], total: 4 }, { team: 'CLE', games: [2], total: 2 }],
      mine: [{ player: makePlayer('p1', 'Tyrese Maxey', 'PHI'), owner_id: 'm01', games: [3], total: 3, value: 7.4, weighted: 81 }],
      free_agents: [{ player: makePlayer('p2', 'Free Guy', 'PHI'), owner_id: null, games: [4], total: 4, value: 1, weighted: 4 }],
      notes: [],
    }
    render(<ScheduleTab sessionId="s" client={client({ seasonSchedule: vi.fn().mockResolvedValue(s) })} />)
    const mine = await screen.findByRole('table', { name: 'Your players' })
    const three = within(mine).getByRole('img', { name: '3 games' })
    expect(three).toBeInTheDocument()
    // pips are decoration: lit up to the count, empty up to the max of the shown rows
    expect(within(three).getByText('●●●○')).toHaveAttribute('aria-hidden', 'true')
    expect(within(screen.getByRole('table', { name: 'Most games' })).getByRole('img', { name: '4 games' })).toHaveTextContent('●●●●')
  })

  it('Punt finder says not to punt when the balanced plan wins the most weeks', async () => {
    const r: SeasonPuntResponse = {
      ids: IDS,
      keys: ['PTS', 'BLK'],
      baseline: { ...scenario(null, 0.64), swaps: [], delta_vs_baseline: 0 },
      scenarios: [scenario(null, 0.68), scenario('BLK', 0.67, 0.59), scenario('PTS', 0.6, 0.4)],
      needs: NEEDS,
      notes: ['Each plan adds at most 2 free agents; trades are not considered.'],
    }
    render(<PuntTab sessionId="s" client={client({ seasonPunt: vi.fn().mockResolvedValue(r) })} />)
    expect(await screen.findByTestId('punt-verdict')).toHaveTextContent("Don't punt")
    const plans = screen.getAllByTestId('punt-plan')
    expect(plans).toHaveLength(3)
    expect(within(plans[0]).getByText('add Jalen Smith for Aday Mara')).toBeInTheDocument()
  })

  it('punt meter value equals win_prob, with plan_win_prob as the conceded line', async () => {
    const r: SeasonPuntResponse = {
      ids: IDS,
      keys: ['PTS', 'BLK'],
      baseline: { ...scenario(null, 0.64), swaps: [], delta_vs_baseline: 0 },
      scenarios: [scenario(null, 0.68), scenario('BLK', 0.67, 0.59)],
      needs: NEEDS,
      notes: [],
    }
    render(<PuntTab sessionId="s" client={client({ seasonPunt: vi.fn().mockResolvedValue(r) })} />)
    const plans = await screen.findAllByTestId('punt-plan')
    const meter = within(plans[1]).getByRole('meter', { name: /Punt .*week/i })
    expect(meter).toHaveAttribute('value', '0.67')
    expect(meter).toHaveAttribute('min', '0')
    expect(meter).toHaveAttribute('max', '1')
    expect(plans[1]).toHaveTextContent('67%')
    expect(plans[1]).toHaveTextContent(/If you concede (Blocks|BLK) every week: 59%/)
    expect(plans[0]).not.toHaveTextContent(/concede/)
  })
})
