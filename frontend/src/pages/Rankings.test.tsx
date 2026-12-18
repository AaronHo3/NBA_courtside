import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { RankingMeta, RankingRow } from '@/lib/types'
import { RankingTable } from './rankings/RankingTable'
import { RankingPodium } from './rankings/RankingPodium'

const ratings: Record<number, { player_id: number; ovr: number | null; tier: string | null; reason: string | null; source: string; fetched_at: null }> = {
  1: { player_id: 1, ovr: 97, tier: 'Pink Diamond', reason: null, source: 'demo', fetched_at: null },
  2: { player_id: 2, ovr: null, tier: null, reason: 'not enough games', source: 'demo', fetched_at: null },
}
const ratedSeasons = vi.hoisted(() => [] as Array<string | undefined>)
vi.mock('@/hooks/useApi', () => ({
  useStatus: () => ({ data: undefined }),
  useMetricIndex: () => ({ get: () => undefined, list: [] }),
  useNbaRatings: (season?: string) => (ratedSeasons.push(season), { get: (id: number) => ratings[id], meta: undefined, isLoading: false, isError: false }),
}))

// jsdom has no layout; give elements a height so the virtualiser renders rows.
const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
beforeAll(() => Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 400 }))
afterAll(() => { if (offsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeight) })

const meta: RankingMeta = {
  population_size: 2, normalization: 'percentile', normalization_of_counting_stats: 'per_game', min_gp: 10, min_minutes: 100, mode: 'rate', disclaimer: '',
  components: [{ metric: 'pts', weight: 1, higher_is_better: true, label: 'Points', kind: 'counting', scaled: true }],
}
const row = (rank: number, id: number, name: string, score: number): RankingRow => ({
  rank, player_id: id, full_name: name, team_abbreviation: 'BOS', position: 'G', age: 25, gp: 60, min: 30, score, eligible: true, missing: [], pts: 20,
  contributions: [{ metric: 'pts', raw: 20, normalized: score, normalization: 'percentile', higher_is_better: true, weight: 1, contribution: score, population_size: 2 }],
})

describe('Rankings', () => {
  it('pins the player column in the ranking table', () => {
    render(<MemoryRouter><RankingTable rows={[row(1, 1, 'Alpha Guard', 90), row(2, 2, 'Bravo Wing', 40)]} meta={meta} colors={new Map([['pts', '#f00']])} season="2024-25" /></MemoryRouter>)
    const [firstHead] = screen.getAllByRole('columnheader')
    expect(firstHead).toHaveTextContent('Player')
    expect(firstHead).toHaveStyle({ position: 'sticky', left: '0px' })
    const firstRow = screen.getAllByRole('row')[1]
    const firstCell = within(firstRow).getAllByRole('cell')[0]
    expect(firstCell).toHaveTextContent('Alpha Guard')
    expect(firstCell).toHaveStyle({ position: 'sticky', left: '0px' })
    expect(within(firstRow).getAllByRole('cell')[1]).toHaveTextContent('1')
  })

  it('sorts the player column by name', async () => {
    const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].textContent)
    render(<MemoryRouter><RankingTable rows={[row(1, 1, 'Charlie Big', 90), row(2, 2, 'Alpha Guard', 70), row(3, 3, 'Bravo Wing', 40)]} meta={meta} colors={new Map([['pts', '#f00']])} season="2024-25" /></MemoryRouter>)
    const rankHead = screen.getByRole('columnheader', { name: /Rank/ })
    expect(rankHead).toHaveAttribute('aria-sort', 'ascending')
    expect(names()[0]).toContain('Charlie Big')
    const playerHead = screen.getByRole('columnheader', { name: /^Player/ })
    fireEvent.click(playerHead)
    expect(playerHead).toHaveAttribute('aria-sort', 'ascending')
    expect(names().map((n) => n?.match(/Alpha Guard|Bravo Wing|Charlie Big/)?.[0])).toEqual(['Alpha Guard', 'Bravo Wing', 'Charlie Big'])
    fireEvent.click(rankHead)
    expect(names()[0]).toContain('Charlie Big')
  })

  it("shows each player's NBA OVR tier", () => {
    render(<MemoryRouter><RankingTable rows={[row(1, 1, 'Alpha Guard', 90), row(2, 2, 'Bravo Wing', 40)]} meta={meta} colors={new Map([['pts', '#f00']])} season="2024-25" /></MemoryRouter>)
    const ovrHead = screen.getByRole('columnheader', { name: /OVR/ })
    expect(ovrHead.querySelector('[title]')).toHaveAttribute('title', expect.stringMatching(/^NBA OVR: 2024-25 regular season, Balanced lens/))
    expect(new Set(ratedSeasons)).toEqual(new Set(['2024-25']))
    const [, first, second] = screen.getAllByRole('row')
    expect(within(first).getAllByRole('cell')[2]).toHaveTextContent('97 Pink Diamond')
    expect(within(second).getAllByRole('cell')[2]).toHaveTextContent('—')
    expect(screen.queryByRole('columnheader', { name: /movement/i })).toBeNull()
  })

  it('sorts by OVR with unrated last', () => {
    const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].textContent)
    render(<MemoryRouter><RankingTable rows={[row(1, 2, 'Bravo Wing', 90), row(2, 1, 'Alpha Guard', 40)]} meta={meta} colors={new Map([['pts', '#f00']])} season="2024-25" /></MemoryRouter>)
    fireEvent.click(screen.getByRole('columnheader', { name: /OVR/ }))
    expect(names()[0]).toContain('Alpha Guard')
    fireEvent.click(screen.getByRole('columnheader', { name: /OVR/ }))
    expect(names()[names().length - 1]).toContain('Bravo Wing')
  })

  it('puts the top three on a podium of cards with rank and lens score, rated for the ranked season', () => {
    ratedSeasons.length = 0
    const rows = [row(1, 1, 'Alpha Guard', 90), row(2, 2, 'Bravo Wing', 80), row(3, 3, 'Charlie Big', 70), row(4, 4, 'Delta Forward', 60)]
    render(<MemoryRouter><RankingPodium rows={rows} meta={meta} season="2024-25" lens="Balanced profile" /></MemoryRouter>)
    const podium = screen.getByRole('list', { name: 'Top 3 by Balanced profile' })
    const items = within(podium).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveTextContent('#1')
    expect(items[0]).toHaveTextContent('Score 90.0')
    expect(within(items[0]).getByRole('button', { name: /Alpha Guard, NBA OVR 97/ })).toBeInTheDocument()
    expect(items[2]).toHaveTextContent('Charlie Big')
    expect(screen.queryByText('Delta Forward')).toBeNull()
    expect(new Set(ratedSeasons)).toEqual(new Set(['2024-25']))
  })

  it('shows no podium when nobody is eligible', () => {
    const { container } = render(<MemoryRouter><RankingPodium rows={[]} meta={meta} season="2024-25" lens="Balanced profile" /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })
})
