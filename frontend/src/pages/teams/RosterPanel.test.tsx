import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { RosterRow, TeamSeason } from '@/lib/types'
import { RosterPanel } from './RosterPanel'

vi.mock('@/components/charts/Plot', () => ({
  Plot: () => <div data-testid="plot" />,
  useChartTheme: () => ({ theme: 'dark', ink: '#fff', ink2: '#ccc', ink3: '#999', axis: '#444', accent: '#f80', surface: '#111', series: ['#f80', '#0af'] }),
}))
const ratedSeasons = vi.hoisted(() => [] as Array<string | undefined>)
vi.mock('@/hooks/useApi', () => ({
  useNbaRatings: (season?: string) => (ratedSeasons.push(season), { get: () => undefined, meta: undefined, isLoading: true, isError: false }),
  useStatus: () => ({ data: undefined }),
  useMetricIndex: () => ({ get: () => undefined, list: [] }),
}))

const roster = (id: number, name: string, min: number) =>
  ({ player_id: id, full_name: name, team_abbreviation: 'OKC', position: 'G', gp: 10, min, pts: min, mpg: min / 10, traded: false, share_min: null, share_pts: null }) as unknown as RosterRow
const team = { abbreviation: 'OKC', season: '2023-24' } as unknown as TeamSeason

function Probe() {
  return <span data-testid="where">{useLocation().pathname + useLocation().search}</span>
}

describe('RosterPanel', () => {
  it('opens with the roster as a hand of cards by minutes', async () => {
    render(
      <MemoryRouter initialEntries={['/teams']}>
        <RosterPanel roster={[roster(1, 'Thirty Min', 30), roster(2, 'Ten Min', 10), roster(3, 'Twenty Min', 20)]} team={team} />
        <Routes><Route path="*" element={<Probe />} /></Routes>
      </MemoryRouter>,
    )
    const hand = screen.getByRole('list', { name: /roster/ })
    expect(hand).toHaveClass('gx-hand')
    const names = within(hand).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    expect(names).toEqual(['Thirty Min, NBA OVR, Unrated', 'Twenty Min, NBA OVR, Unrated', 'Ten Min, NBA OVR, Unrated'])
    await userEvent.click(within(hand).getAllByRole('button')[1])
    expect(screen.getByTestId('where')).toHaveTextContent('/players/3?season=2023-24')
    expect(new Set(ratedSeasons)).toEqual(new Set(['2023-24']))
  })
})
