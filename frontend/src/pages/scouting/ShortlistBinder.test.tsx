import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { NbaRatings } from '@/hooks/useApi'
import type { ShortlistEntry } from '@/lib/types'
import { ShortlistBinder } from './ShortlistBinder'

const ratedSeasons = vi.hoisted(() => [] as Array<string | undefined>)
vi.mock('@/hooks/useApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useApi')>()
  return {
    ...actual,
    useNbaRatings: (season?: string): NbaRatings => (ratedSeasons.push(season), {
      get: (id) => (id === 1 ? { player_id: 1, ovr: 88, tier: 'Amethyst', reason: null, source: 'demo', fetched_at: null } : undefined),
      meta: undefined,
      isLoading: false,
      isError: false,
    }),
    useStatus: () => ({ data: undefined }),
  }
})

const entry = (over: Partial<ShortlistEntry>): ShortlistEntry => ({
  player_id: 1, rank: 1, score: 81.25, eligible: true, missing: [], contributions: [], added_by: 'candidates', pinned: false, note: null,
  created_at: '', updated_at: '', full_name: 'Alpha Big', team_abbreviation: 'BOS', position: 'C', ...over,
})

function binder(entries: ShortlistEntry[], onPin = vi.fn(), onRemove = vi.fn()) {
  render(
    <MemoryRouter>
      <ShortlistBinder entries={entries} season="2025-26" onPin={onPin} onRemove={onRemove} />
    </MemoryRouter>,
  )
  return { onPin, onRemove }
}

describe('ShortlistBinder', () => {
  it("rates the shortlist's season", () => {
    ratedSeasons.length = 0
    binder([entry({})])
    expect(new Set(ratedSeasons)).toEqual(new Set(['2025-26']))
  })

  it('renders one card per entry in rank order', () => {
    binder([entry({ player_id: 2, rank: 2, full_name: 'Bravo Wing' }), entry({})])
    const items = within(screen.getByRole('list', { name: 'Shortlist cards' })).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual([expect.stringContaining('Alpha Big'), expect.stringContaining('Bravo Wing')])
    expect(within(items[0]).getByText('81.3')).toBeInTheDocument()
  })

  it('entry without a name falls back to its id', () => {
    binder([entry({ player_id: 42, full_name: null, team_abbreviation: null, position: null })])
    expect(screen.getAllByText('Player 42').length).toBeGreaterThan(0)
  })

  it('pin and remove call back with the entry', () => {
    const e = entry({})
    const { onPin, onRemove } = binder([e])
    fireEvent.click(screen.getByRole('button', { name: 'Pin Alpha Big' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Alpha Big' }))
    expect(onPin).toHaveBeenCalledWith(e)
    expect(onRemove).toHaveBeenCalledWith(e)
  })

  it('pinned and ineligible entries show their tags', () => {
    binder([entry({ pinned: true, eligible: false, missing: ['oreb_pct'] })])
    expect(screen.getByText('pinned')).toBeInTheDocument()
    expect(screen.getByText('Ineligible: missing oreb_pct')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unpin Alpha Big' })).toBeInTheDocument()
  })

  it('renders nothing without entries', () => {
    const { container } = render(<MemoryRouter><ShortlistBinder entries={[]} season="2025-26" onPin={vi.fn()} onRemove={vi.fn()} /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })

  it('a long note is shortened on the card', () => {
    const note = 'Strong closeout speed but needs to finish better through contact at the rim'
    binder([entry({ note })])
    expect(screen.queryByText(note)).toBeNull()
    expect(screen.getByText(/^Strong closeout speed but needs to…$/)).toHaveAttribute('title', note)
  })
})
