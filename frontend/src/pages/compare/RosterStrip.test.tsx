import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { NbaRatings } from '@/hooks/useApi'
import type { NbaRatingRow } from '@/lib/types'
import { RosterStrip } from './RosterStrip'
import type { ComparedPlayer } from './model'

const rows: Record<number, NbaRatingRow> = {
  1: { player_id: 1, ovr: 91, tier: 'Diamond', reason: null, source: 'demo', fetched_at: null },
  2: { player_id: 2, ovr: 72, tier: 'Emerald', reason: null, source: 'demo', fetched_at: null },
}

const ratedSeasons = vi.hoisted(() => [] as Array<string | undefined>)
vi.mock('@/hooks/useApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useApi')>()
  return {
    ...actual,
    useNbaRatings: (season?: string): NbaRatings => (ratedSeasons.push(season), { get: (id) => rows[id], meta: undefined, isLoading: false, isError: false }),
    useStatus: () => ({ data: undefined }),
  }
})

const players = [
  { id: 1, name: 'Player A', team: 'OKC', position: 'G' },
  { id: 2, name: 'Player B', team: 'BOS', position: 'F' },
] as ComparedPlayer[]

function Probe() {
  return <span data-testid="where">{useLocation().pathname + useLocation().search}</span>
}

function renderStrip(onRemove = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/compare']}>
        <RosterStrip players={players} colors={['#f00', '#0f0']} onAdd={() => {}} onRemove={onRemove} onClear={() => {}} overflow={0} season="2022-23" />
        <Routes>
          <Route path="*" element={<Probe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return onRemove
}

describe('RosterStrip', () => {
  it('shows each compared player as a card with a remove button', async () => {
    const onRemove = renderStrip()
    const list = screen.getByRole('list', { name: 'Players in this comparison' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(within(list).getByRole('button', { name: /Player A, NBA OVR 91, Diamond/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Remove Player A/ }))
    expect(onRemove).toHaveBeenCalledWith(1)
    await userEvent.click(screen.getByRole('button', { name: /Player B, NBA OVR 72, Emerald/ }))
    expect(screen.getByTestId('where')).toHaveTextContent('/players/2?season=2022-23')
    expect(new Set(ratedSeasons)).toEqual(new Set(['2022-23']))
  })
})
