import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { NbaTrendMeta, NbaTrendRow } from '@/lib/types'
import Trends from './Trends'

const calls: Array<string | undefined> = []
let state: { data?: { data: NbaTrendRow[]; meta: NbaTrendMeta }; isLoading: boolean; error: unknown } = { isLoading: false, error: null }
vi.mock('@/hooks/useApi', () => ({
  useNbaTrends: (season?: string) => {
    calls.push(season)
    return { ...state, refetch: () => {} }
  },
}))

const D = ['2025-11-01', '2025-11-20', '2025-11-30', '2025-12-06']
const row = (id: number, name: string, pos: string[], ovrs: number[], source = 'demo'): NbaTrendRow => ({
  player_id: id, name, team: 'BOS', positions: pos, points: ovrs.map((ovr, i) => ({ date: D[i], ovr })), source, fetched_at: null,
})
const meta = (over: Partial<NbaTrendMeta> = {}): NbaTrendMeta => ({
  season: '2025-26', seasons: ['2025-26', '2024-25'], season_type: 'Regular Season', dates: D, latest_date: D[3],
  label: 'Trend OVR — uses plus/minus in place of net rating', min_gp: 10, min_minutes: 100, reason: null, ...over,
})

function page() {
  return render(<MemoryRouter><Trends /></MemoryRouter>)
}

describe('Trends page', () => {
  beforeEach(() => {
    calls.length = 0
    state = { isLoading: false, error: null, data: { data: [row(1, 'Alpha Guard', ['G'], [60, 62, 70, 75]), row(2, 'Bravo Big', ['C'], [80, 80, 79, 70])], meta: meta() } }
  })

  it('shows the label copy verbatim and the board', () => {
    page()
    expect(screen.getByText('Trend OVR — uses plus/minus in place of net rating')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Risers' })).toHaveTextContent('Alpha Guard')
    expect(screen.getByRole('list', { name: 'Fallers' })).toHaveTextContent('Bravo Big')
  })

  it('season picker lists the seasons and refetches with the choice', () => {
    page()
    const select = screen.getByLabelText('Season')
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['2025-26', '2024-25'])
    fireEvent.change(select, { target: { value: '2024-25' } })
    expect(calls).toContain('2024-25')
  })

  it('never shows another season\'s board while the picked season loads', () => {
    render(<MemoryRouter initialEntries={['/trends?season=2024-25']}><Trends /></MemoryRouter>)
    expect(screen.queryByRole('list', { name: 'Risers' })).toBeNull()
    expect(screen.getByText(/Rebuilding the season/)).toBeInTheDocument()
    expect(screen.getByLabelText('Season')).toHaveValue('2024-25')
  })

  it('marks demo data', () => {
    page()
    expect(screen.getByText('Demo (synthetic)')).toBeInTheDocument()
  })

  it('explains early-season moves', () => {
    page()
    expect(screen.getByText(/Early-season moves partly reflect more players reaching 10 games\./)).toBeInTheDocument()
  })

  it('empty state uses the reason', () => {
    state = { isLoading: false, error: null, data: { data: [], meta: meta({ dates: [], latest_date: null, reason: 'no game logs for this season' }) } }
    page()
    expect(screen.getByText('no game logs for this season')).toBeInTheDocument()
  })
})
