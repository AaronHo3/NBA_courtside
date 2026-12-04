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

  it('fades players no longer on the team only when the roster highlight is on, keeping them in order', () => {
    const mixed = rows.map((r) => ({ ...r, on_roster: r.player.player_id !== 'c' }))
    const { rerender } = render(<PerformerCards rows={mixed} categories={CATS} owner="yours" selectedId={null} onOpen={vi.fn()} />)
    expect(screen.getByRole('button', { name: /Cold Case/ }).className).not.toContain('gx-card--faded')
    expect(screen.queryByText('not on team')).toBeNull()
    // the owner line is factual whatever the toggle: he is no longer yours
    expect(within(screen.getByRole('button', { name: /Cold Case/ })).getAllByText(/formerly yours/).length).toBeGreaterThan(0)
    expect(within(screen.getByRole('button', { name: /Hot Hand/ })).queryAllByText(/formerly/)).toHaveLength(0)
    rerender(<PerformerCards rows={mixed} categories={CATS} owner="yours" selectedId={null} onOpen={vi.fn()} highlightRoster />)
    const cold = screen.getByRole('button', { name: /Cold Case/ })
    expect(cold.className).toContain('gx-card--faded')
    expect(within(cold).getByText('not on team')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Hot Hand/ }).className).not.toContain('gx-card--faded')
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(4)
  })

  it('a rostered player without games for the team shows a dash for value and a "no games yet" tag', () => {
    const fresh = { ...row('e', 'New Pickup', null, { PTS: 0, REB: 0 }, 5), games: 0, contribution: 0, contribution_per_game: null, on_roster: true, flags: ['no games'] } as PerformerRow
    render(<PerformerCards rows={[...rows, fresh]} categories={CATS} owner="yours" selectedId={null} onOpen={vi.fn()} />)
    const card = screen.getByRole('button', { name: /New Pickup/ })
    expect(within(card).getByText('no games yet')).toBeInTheDocument()
    expect(within(card).getByText('Value/g').parentElement).toHaveTextContent('—')
    expect(within(screen.getByRole('button', { name: /Hot Hand/ })).queryByText('no games yet')).toBeNull()
  })
})
