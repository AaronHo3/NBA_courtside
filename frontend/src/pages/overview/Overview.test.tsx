import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, MemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { vi } from 'vitest'
import { api, ApiError } from '@/fantasy/api/client'
import type { AlertView, BriefResponse, CategoryDef, MatchupOddsView, PerformerRow, PerformersResponse, PlayerView, PredictionsResponse, SeasonOverview, TeamPowerView } from '@/fantasy/api/types'
import { makePlayer } from '@/fantasy/test/seasonFixtures'
import { SESSION_KEY } from '@/fantasy/lib/storage'
import Overview from '../Overview'
import { FeatureCard } from './FeatureCard'

const mockData = vi.hoisted(() => ({ current: null as unknown }))
// A null mock falls through to the real hook, so a test can drive the copilot API instead.
vi.mock('./useOverviewData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./useOverviewData')>()
  return { useOverviewData: () => mockData.current ?? actual.useOverviewData() }
})
vi.mock('@/hooks/useApi', () => ({ useStatus: () => ({ data: undefined }) }))

const cat = (key: string, label: string, higher = true): CategoryDef => ({ key, label, higher_is_better: higher, kind: 'counting' } as CategoryDef)
const CATEGORIES = [cat('PTS', 'Points'), cat('REB', 'Rebounds'), cat('FG_PCT', 'FG%'), cat('TO', 'Turnovers', false), cat('FT_PCT', 'FT%'), cat('FG3M', 'Threes made')]

const odds: MatchupOddsView = {
  period: 1, manager_a: 'm05', manager_b: 'm02', expected_a: 4.36, expected_b: 1.64,
  p_win_a: 0.9433, p_tie: 0.0333, p_win_b: 0.0233,
  // deliberately not in value order, with both close boundaries (0.40 and 0.60)
  cat_p_a: { PTS: 0.9675, REB: 0.6, FG_PCT: 0.4317, TO: 0.12, FT_PCT: 0.4, FG3M: 0.9075 },
  modal_score: [5, 1], games_a: 40, games_b: 28, notes: ['Jalen Duren is OUT / on IR: 0 games this week'],
}

const power = (id: string, name: string, rank: number, isUser = false): TeamPowerView => ({
  manager_id: id, name, is_user: isUser, expected_cats: isUser ? 4.56 : 3, rank,
  cat_win_prob: isUser ? { PTS: 0.43, REB: 0.65, FG_PCT: 0.61, TO: 0.55, FT_PCT: 0.56, FG3M: 0.4 } : {}, z: {}, n_players: 13, n_ir: 1,
})

function overview(patch: Partial<SeasonOverview> = {}): SeasonOverview {
  return {
    ids: {} as SeasonOverview['ids'], linked: true, league_name: 'Courtside demo league', synced_at: null, summary: null, warnings: [],
    current_period: 1, league_categories: CATEGORIES, manager_names: { m05: 'Aaron', m02: 'Manager 02' },
    power: [power('m02', 'Manager 02', 1), power('m05', 'Aaron', 2, true)], movement: {}, matchups: [],
    user_matchup: { period: 1, home_manager_id: 'm05', away_manager_id: 'm02', odds },
    ...patch,
  }
}

const predictions = (decided: number): PredictionsResponse => ({
  ids: {} as PredictionsResponse['ids'], predictions: [],
  summary: { n_predicted: 6, n_decided: decided, n_correct: decided ? 4 : 0, hit_rate: decided ? 4 / decided : null, brier: decided ? 0.18 : null, by_period: {} },
})

const q = <T,>(data: T | undefined) => ({ data, isLoading: false, error: null, refetch: vi.fn() })

interface SetupOpts {
  ov?: SeasonOverview
  decided?: number
  linked?: boolean
  sid?: string | null
  brief?: { data?: BriefResponse; error?: Error }
  performers?: PerformersResponse
}

function setup({ ov = overview(), decided = 0, linked = true, sid = 'demo1' as string | null, brief, performers }: SetupOpts = {}) {
  mockData.current = {
    ctx: { sessionId: sid, isComplete: true, isDemo: false },
    overview: q(sid ? ov : undefined),
    performers: q(performers),
    predictions: q(predictions(decided)),
    brief: brief ? { data: brief.data, isLoading: false, error: brief.error ?? null, refetch: vi.fn() } : undefined,
    userId: ov.power.find((p) => p.is_user)?.manager_id ?? null,
    linked,
  }
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><Overview /></MemoryRouter>
    </QueryClientProvider>,
  )
}

const player = (id: string, name: string, ovr: number | null, nbaId: number | null = Number(id.replace(/\D/g, '')) || null): PlayerView =>
  ({ ...makePlayer(id, name), ovr, nba_id: nbaId, espn_id: null }) as PlayerView

function makeBrief(patch: Partial<BriefResponse> = {}): BriefResponse {
  return {
    ids: {} as BriefResponse['ids'], date: '2026-10-25', period: 1, opponent_id: 'm02', opponent: 'Manager 02', record: [0, 0, 0],
    categories: [{ key: 'PTS', label: 'Points', mine: 120, theirs: 100, leader: 'me', close: false }] as BriefResponse['categories'],
    playing_today: [], slots: 10, injured: [], alerts: [], pickups: [], headline: '', lines: [],
    ...patch,
  }
}

function performersOf(rows: { p: PlayerView; onRoster: boolean }[]): PerformersResponse {
  return {
    period: 1,
    categories: CATEGORIES,
    contributors: rows.map(({ p, onRoster }, i) => ({ rank: i + 1, player: p, on_roster: onRoster, games: 1, flags: [] })),
    overperformers: [],
  } as unknown as PerformersResponse
}

describe('Overview', () => {
  it('shows win, tie and lose chances separately', () => {
    setup()
    const outcome = screen.getByTestId('matchup-outcome')
    expect(outcome).toHaveTextContent(/Win\s*94%/)
    expect(outcome).toHaveTextContent(/Tie\s*3%/)
    expect(outcome).toHaveTextContent(/Lose\s*2%/)
    expect(outcome).toHaveTextContent(/simulated/i)
    expect(screen.getByRole('heading', { name: 'Aaron (you) vs Manager 02' })).toBeInTheDocument()
    expect(screen.getByTestId('matchup-expected')).toHaveTextContent('Expected categories 4.4 – 1.6 of 6')
    expect(screen.getByTestId('matchup-games')).toHaveTextContent('Games 40 · 28 (scheduled this week)')
  })

  it('shows the odds from my side when I am manager_b', () => {
    const flipped: MatchupOddsView = { ...odds, manager_a: 'm02', manager_b: 'm05', p_win_a: 0.2, p_tie: 0.1, p_win_b: 0.7, cat_p_a: { PTS: 0.3 } }
    setup({ ov: overview({ user_matchup: { period: 1, home_manager_id: 'm02', away_manager_id: 'm05', odds: flipped } }) })
    const outcome = screen.getByTestId('matchup-outcome')
    expect(outcome).toHaveTextContent(/Win\s*70%/)
    expect(outcome).toHaveTextContent(/Tie\s*10%/)
    expect(outcome).toHaveTextContent(/Lose\s*20%/)
    const pts = screen.getAllByTestId('category-row').find((r) => within(r).getByTestId('category-label').textContent?.trim() === 'Points')
    expect(pts).toHaveTextContent('70%')
  })

  it('lists exactly the league\'s categories in league order', () => {
    setup()
    const rows = screen.getAllByTestId('category-row')
    expect(rows.map((r) => within(r).getByTestId('category-label').textContent?.replace('↓', '').trim())).toEqual(CATEGORIES.map((c) => c.label))
    expect(rows[0]).toHaveTextContent('97%')
  })

  it('marks close categories with the word close', () => {
    setup()
    const rows = screen.getAllByTestId('category-row')
    const closeLabels = rows.filter((r) => within(r).queryByText('close')).map((r) => within(r).getByTestId('category-label').textContent?.trim())
    expect(closeLabels).toEqual(['Rebounds', 'FG%', 'FT%'])
  })

  it('explains the empty track record in one sentence', () => {
    setup({ decided: 0 })
    expect(screen.getByText('Results are scored after each scoring period ends; the first arrives after week 1.')).toBeInTheDocument()
    expect(screen.queryByText('Projection hit rate')).not.toBeInTheDocument()
    expect(screen.queryByText('Brier score')).not.toBeInTheDocument()
  })

  it('keeps hit rate and Brier tiles once matchups are decided', () => {
    setup({ decided: 6 })
    expect(screen.getByText('Projection hit rate')).toBeInTheDocument()
    expect(screen.getByText('Brier score')).toBeInTheDocument()
  })

  it('shows the rank and the three weakest categories in the outlook', () => {
    setup()
    expect(screen.getByTestId('outlook-rank')).toHaveTextContent('#2 of 2')
    expect(screen.getByTestId('outlook-vulnerable')).toHaveTextContent('Vulnerable: Threes made 40% · Points 43% · Turnovers 55%')
  })

  it('offers next actions built from the session', () => {
    setup()
    const actions = screen.getByTestId('next-actions')
    expect(within(actions).getByRole('link', { name: /Review free agents/ })).toHaveAttribute('href', '/fantasy?session=demo1#/season?tab=free-agents')
    expect(within(actions).getByRole('link', { name: /Review free agents/ })).toHaveTextContent('Your weakest: Threes made, Points, Turnovers')
    expect(within(actions).getByRole('link', { name: /See this week's performers/ })).toHaveAttribute('href', '/fantasy?session=demo1#/performers?team=m05&week=1')
    expect(within(actions).getByRole('link', { name: /Open my matchup/ })).toHaveAttribute('href', '/fantasy?session=demo1#/season?tab=matchups')
  })

  it('handles a bye week without odds', () => {
    setup({ ov: overview({ user_matchup: { period: 1, home_manager_id: 'm05', away_manager_id: null, odds: null } }) })
    expect(screen.getByTestId('matchup-none')).toHaveTextContent(/bye week/i)
    expect(screen.queryByTestId('matchup-outcome')).not.toBeInTheDocument()
  })

  it('asks to link the league when not linked, and has no next actions', () => {
    setup({ ov: overview({ linked: false }), linked: false })
    expect(screen.getByText('Not linked to an ESPN league')).toBeInTheDocument()
    expect(screen.queryByTestId('next-actions')).not.toBeInTheDocument()
  })

  it('points to setup with no session', () => {
    setup({ sid: null })
    expect(screen.getByRole('link', { name: /Open setup/ })).toHaveAttribute('href', '/fantasy#/setup')
  })

  it('treats a saved session the service no longer has as no session open', async () => {
    mockData.current = null
    window.localStorage.setItem(SESSION_KEY, 'gone1')
    const getSession = vi.spyOn(api, 'getSession').mockRejectedValue(new ApiError(404, 'not_found', 'Session not found'))
    try {
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter><Overview /></MemoryRouter>
        </QueryClientProvider>,
      )
      expect(await screen.findByText('No fantasy session open')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Open setup/ })).toHaveAttribute('href', '/fantasy#/setup')
      expect(screen.queryByRole('link', { name: /Continue draft/ })).not.toBeInTheDocument()
      expect(screen.queryByText('Draft in progress')).not.toBeInTheDocument()
      await waitFor(() => expect(window.localStorage.getItem(SESSION_KEY)).toBeNull())
    } finally {
      getSession.mockRestore()
      window.localStorage.removeItem(SESSION_KEY)
    }
  })
})

describe('Overview lobby', () => {
  it('leads with the jumbotron and keeps the simulated odds in a disclosure', () => {
    const { container } = setup({ brief: { data: makeBrief() } })
    const board = container.querySelector('.gx-board--jumbotron')
    expect(board).not.toBeNull()
    expect(board).toHaveTextContent('WEEK 1')
    expect(within(screen.getByTestId('matchup-odds')).getByTestId('matchup-outcome')).toBeInTheDocument()
    expect(board?.querySelector('.gx-board-foot')?.textContent).toMatch(/^projected:/)
  })

  it('overview lobby falls back to the projected board', () => {
    const { container } = setup({ brief: { data: makeBrief({ categories: [] }) } })
    const board = container.querySelector('.gx-board--jumbotron')
    expect(board).not.toBeNull()
    expect(board).toHaveTextContent('projected')
  })

  it('bye', () => {
    const { container } = setup({
      ov: overview({ user_matchup: { period: 1, home_manager_id: 'm05', away_manager_id: null, odds: null } }),
      brief: { data: makeBrief({ categories: [], opponent: null, opponent_id: null }) },
    })
    const board = container.querySelector('.gx-board--jumbotron')
    expect(board).not.toBeNull()
    expect(board).toHaveTextContent('bye week')
    expect(screen.queryByTestId('matchup-odds')).not.toBeInTheDocument()
  })

  it('brief error keeps the matchup summary', () => {
    const { container } = setup({ brief: { error: new Error('x') } })
    expect(screen.getByTestId('matchup-outcome')).toBeVisible()
    expect(screen.queryByTestId('matchup-odds')).not.toBeInTheDocument()
    expect(container.querySelector('.gx-board--jumbotron')).toBeNull()
  })

  it('shows the roster as a hand: playing today first, then the rest', () => {
    const today = player('nba:1', 'Today Guy', 80)
    const low = player('nba:2', 'Low Guy', 72)
    const high = player('nba:3', 'High Guy', 90)
    const former = player('nba:4', 'Former Guy', 95)
    setup({
      brief: { data: makeBrief({ playing_today: [today] }) },
      performers: performersOf([{ p: today, onRoster: true }, { p: low, onRoster: true }, { p: high, onRoster: true }, { p: former, onRoster: false }]),
    })
    const playing = screen.getByRole('list', { name: 'Playing today (1 / 10)' })
    expect(within(playing).getAllByRole('button')).toHaveLength(1)
    const rest = screen.getByRole('list', { name: 'Rest of the roster' })
    const names = within(rest).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '')
    expect(names).toHaveLength(2)
    expect(names[0]).toMatch(/High Guy/)
    expect(names[1]).toMatch(/Low Guy/)
    expect(screen.queryByRole('button', { name: /Former Guy/ })).not.toBeInTheDocument()
  })

  it('falls back to today\'s players while performers has no box scores yet', () => {
    const today = player('nba:1', 'Today Guy', 80)
    setup({ brief: { data: makeBrief({ playing_today: [today] }) }, performers: performersOf([]) })
    expect(within(screen.getByRole('list', { name: 'Playing today (1 / 10)' })).getByRole('button', { name: /Today Guy/ })).toBeInTheDocument()
  })

  it('card without an NBA id opens performers', () => {
    const noId = player('espn:77', 'Two Way Guy', 61, null)
    mockData.current = {
      ctx: { sessionId: 'demo1', isComplete: true, isDemo: false },
      overview: q(overview()),
      performers: q(performersOf([{ p: noId, onRoster: true }])),
      predictions: q(predictions(0)),
      brief: { data: makeBrief(), isLoading: false, error: null, refetch: vi.fn() },
      userId: 'm05',
      linked: true,
    }
    function Probe() {
      const loc = useLocation()
      return <p data-testid="probe">{loc.pathname + loc.search + loc.hash}</p>
    }
    const router = createMemoryRouter([{ path: '/', element: <Overview /> }, { path: '*', element: <Probe /> }], { initialEntries: ['/'] })
    render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>)
    fireEvent.click(screen.getByRole('button', { name: /Two Way Guy/ }))
    expect(screen.getByTestId('probe')).toHaveTextContent('/fantasy?session=demo1#/performers?team=m05&week=1')
  })

  it('card without an NBA id still opens performers when the user team is unknown', () => {
    const noId = player('espn:77', 'Two Way Guy', 61, null)
    mockData.current = {
      ctx: { sessionId: 'demo1', isComplete: true, isDemo: false },
      overview: q(overview()),
      performers: q(performersOf([{ p: noId, onRoster: true }])),
      predictions: q(predictions(0)),
      brief: { data: makeBrief(), isLoading: false, error: null, refetch: vi.fn() },
      userId: null,
      linked: true,
    }
    function Probe() {
      const loc = useLocation()
      return <p data-testid="probe">{loc.pathname + loc.search + loc.hash}</p>
    }
    const router = createMemoryRouter([{ path: '/', element: <Overview /> }, { path: '*', element: <Probe /> }], { initialEntries: ['/'] })
    render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>)
    fireEvent.click(screen.getByRole('button', { name: /Two Way Guy/ }))
    expect(screen.getByTestId('probe')).toHaveTextContent('/fantasy?session=demo1#/performers?week=1')
  })

  it('card with an NBA id opens the profile with a way back to the Overview', () => {
    const p = player('nba:201939', 'Shooter Guy', 88)
    mockData.current = {
      ctx: { sessionId: 'demo1', isComplete: true, isDemo: false },
      overview: q(overview()),
      performers: q(performersOf([{ p, onRoster: true }])),
      predictions: q(predictions(0)),
      brief: { data: makeBrief(), isLoading: false, error: null, refetch: vi.fn() },
      userId: 'm05',
      linked: true,
    }
    function Probe() {
      const loc = useLocation()
      const from = (loc.state as { from?: { href: string; label: string } } | null)?.from
      return <p data-testid="probe">{loc.pathname}|{from ? `${from.label}|${from.href}` : 'none'}</p>
    }
    const router = createMemoryRouter([{ path: '/', element: <Overview /> }, { path: '/players/:id', element: <Probe /> }], { initialEntries: ['/'] })
    render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>)
    fireEvent.click(screen.getByRole('button', { name: /Shooter Guy/ }))
    expect(screen.getByTestId('probe')).toHaveTextContent('/players/201939|Overview|/')
  })

  it('ticker lists alerts', () => {
    const p = player('nba:9', 'Hurt Guy', 70)
    const alerts = [{ kind: 'injury', player: p, message: 'Hurt Guy is out' }] as unknown as AlertView[]
    setup({ brief: { data: makeBrief({ alerts }) } })
    expect(screen.getByRole('region', { name: 'Alerts and injuries' })).toBeInTheDocument()
  })
})

describe('FeatureCard', () => {
  it('tags a contributor flagged as a small sample', () => {
    const row = {
      rank: 1, games: 2, periods: 1, minutes: 60, contribution: 3.2, contribution_per_game: 1.6, expected_contribution: 2, over_expected: 1.2, over_expected_per_game: 0.6,
      actual: {}, expected: null, actual_per_game: {}, flags: ['small sample'],
      player: { player_id: 'nba:1', nba_id: 1, name: 'Small Sample Guy', team: 'BOS', primary_position: 'G', espn_id: null },
    } as unknown as PerformerRow
    render(<MemoryRouter><FeatureCard title="Leading contributor this week" row={row} metric="contribution" href="/x" /></MemoryRouter>)
    expect(screen.getByText(/2 GP · small sample/)).toBeInTheDocument()
  })
})
