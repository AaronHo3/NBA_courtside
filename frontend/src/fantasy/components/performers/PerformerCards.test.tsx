import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CategoryDef, PerformerRow } from '../../api/types'
import { makePlayer } from '../../test/seasonFixtures'
import { PerformerCards } from './PerformerCards'

const CATS = [
  { key: 'PTS', label: 'Points' },
  { key: 'REB', label: 'Rebounds' },
] as unknown as CategoryDef[]

function row(id: string, name: string, over: number | null, cats: Record<string, number>, rank: number): PerformerRow {
  return {
    rank,
    player: makePlayer(id, name),
    games: 3,
    contribution: 9,
    contribution_per_game: 3,
    over_expected_per_game: over,
    contribution_by_category: cats,
  } as unknown as PerformerRow
}

const rows = [
  row('a', 'Hot Hand', 0.9, { PTS: 5, REB: 1 }, 1),
  row('b', 'Steady Eddie', 0.2, { PTS: 1, REB: 4 }, 2),
  row('c', 'Cold Case', -0.9, { PTS: -2, REB: -1 }, 3),
  row('d', 'No Baseline', null, { PTS: 1 }, 4),
]

const renderCards = (onOpen = vi.fn()) => render(<PerformerCards rows={rows} categories={CATS} owner="yours" selectedId={null} onOpen={onOpen} />)

describe('PerformerCards', () => {
  it('cards ordered by contribution', () => {
    renderCards()
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items.map((i) => i.textContent)).toEqual([expect.stringContaining('Hot Hand'), expect.stringContaining('Steady Eddie'), expect.stringContaining('Cold Case'), expect.stringContaining('No Baseline')])
  })

  it('upgraded and dimmed accents follow over_expected_per_game thresholds', () => {
    renderCards()
    const card = (name: string) => screen.getByRole('button', { name: new RegExp(name) })
    expect(card('Hot Hand').className).toContain('gx-card--upgraded')
    expect(card('Steady Eddie').className).not.toMatch(/gx-card--(upgraded|dimmed)/)
    expect(card('Cold Case').className).toContain('gx-card--dimmed')
    expect(card('No Baseline').className).not.toMatch(/gx-card--(upgraded|dimmed)/)
  })

  it('shows the top category by label and omits it when none is positive', () => {
    renderCards()
    expect(within(screen.getByRole('button', { name: /Steady Eddie/ })).getByText('Rebounds')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /Cold Case/ })).queryByText('Top cat')).toBeNull()
  })

  it('clicking a card reports its player id', () => {
    const onOpen = vi.fn()
    renderCards(onOpen)
    fireEvent.click(screen.getByRole('button', { name: /Cold Case/ }))
    expect(onOpen).toHaveBeenCalledWith('c')
  })

  it('shows roster moves on the card as text tags', () => {
    render(<PerformerCards rows={rows} categories={CATS} owner="yours" selectedId={null} onOpen={vi.fn()} moves={{ a: [{ kind: 'add', period: 2 }], c: [{ kind: 'drop', period: 3 }] }} />)
    expect(within(screen.getByRole('button', { name: /Hot Hand/ })).getByText('added wk 2')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /Cold Case/ })).getByText('dropped wk 3')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /Steady Eddie/ })).queryByText(/wk/)).toBeNull()
  })
})
