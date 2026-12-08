import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { TrendSeries } from './trends'
import { TrendsBoard } from './TrendsBoard'

const D = ['2026-11-01', '2026-11-20', '2026-11-30', '2026-12-06']
const mk = (id: string, positions: string[], ovrs: Array<number | null>): TrendSeries => ({
  id,
  name: `Player ${id}`,
  team: 'AAA',
  positions,
  points: ovrs.flatMap((ovr, i) => (ovr === null ? [] : [{ date: D[i], ovr }])),
})

const series = [
  mk('a', ['G'], [50, 60, 70, 72]), // 7d: 60→72 (+12); season +22
  mk('b', ['F'], [90, 88, 80, 75]), // 7d: 88→75 (−13)
  mk('c', ['G', 'F'], [70, 70, 70, 79]), // 7d: +9
  mk('n', ['C'], [null, null, null, 66]), // new
]

function board(over: Partial<Parameters<typeof TrendsBoard>[0]> = {}) {
  return render(<TrendsBoard series={series} dates={D} positions={['G', 'F', 'C']} ratingLabel="NBA OVR" {...over} />)
}

describe('TrendsBoard', () => {
  it('lists risers and fallers for the window', () => {
    board()
    const risers = screen.getByRole('list', { name: 'Risers' })
    expect(within(risers).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Player a'),
      expect.stringContaining('Player c'),
    ])
    expect(within(risers).getByText('+12')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Fallers' })).getByText('−13')).toBeInTheDocument()
  })

  it('window switch changes deltas', () => {
    board()
    fireEvent.click(screen.getByRole('button', { name: 'Season' }))
    expect(within(screen.getByRole('list', { name: 'Risers' })).getByText('+22')).toBeInTheDocument()
  })

  it('position filter changes lists and the rank column', () => {
    board()
    fireEvent.click(screen.getByRole('button', { name: 'F' }))
    const risers = screen.getByRole('list', { name: 'Risers' })
    expect(within(risers).queryByText(/Player a/)).toBeNull()
    expect(screen.getByRole('columnheader', { name: /Rank at F/ })).toBeInTheDocument()
    expect(within(risers).getByText('1st of 2 F')).toBeInTheDocument()
  })

  it('under All, movers and the chart legend rank each player at his own position', () => {
    board()
    const risers = screen.getByRole('list', { name: 'Risers' })
    const a = within(risers).getAllByRole('listitem')[0]
    expect(within(a).getByText('2nd of 2 G')).toBeInTheDocument()
    const legend = screen.getByRole('figure').querySelector('figcaption') as HTMLElement
    expect(within(legend).getByText(/2nd of 2 G/)).toBeInTheDocument()
  })

  it('new players read "new" in the table and stay out of movers', () => {
    board()
    const row = screen.getByRole('rowheader', { name: /Player n/ }).closest('tr')!
    expect(row).not.toHaveAttribute('aria-label')
    expect(within(row).getByText('new')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Risers' })).queryByText(/Player n/)).toBeNull()
  })

  it('the chart starts with the top riser and selecting adds up to six', () => {
    const many = Array.from({ length: 8 }, (_, i) => mk(`p${i}`, ['G'], [60, 60, 60, 61 + i]))
    const { container } = render(<TrendsBoard series={many} dates={D} positions={['G']} ratingLabel="NBA OVR" />)
    expect(container.querySelectorAll('path.gx-trend-line')).toHaveLength(1)
    for (let i = 0; i < 7; i++) {
      const btn = within(screen.getByRole('table')).getByRole('button', { name: `Show Player p${i} on the chart` })
      if (btn.getAttribute('aria-pressed') !== 'true') fireEvent.click(btn)
    }
    expect(container.querySelectorAll('path.gx-trend-line')).toHaveLength(6)
  })

  it('removing a player does not repaint the others', () => {
    const { container } = board()
    const table = screen.getByRole('table')
    const show = (id: string) => fireEvent.click(within(table).getByRole('button', { name: `Show Player ${id} on the chart` }))
    show('b')
    show('c')
    const colourOf = (name: string) => [...container.querySelectorAll('path.gx-trend-line')].find((p) => p.querySelector('title')?.textContent?.startsWith(name))?.getAttribute('class')
    const before = colourOf('Player c')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Player a from the chart' }))
    expect(colourOf('Player c')).toBe(before)
  })

  it('opening a player calls onOpen', () => {
    const onOpen = vi.fn()
    board({ onOpen })
    fireEvent.click(within(screen.getByRole('rowheader', { name: /Player b/ }).closest('tr')!).getByRole('button', { name: 'Player b' }))
    expect(onOpen).toHaveBeenCalledWith('b')
  })

  it('empty state', () => {
    render(<TrendsBoard series={[]} dates={[]} positions={['G']} ratingLabel="NBA OVR" empty="no game logs for this season" />)
    expect(screen.getByText('no game logs for this season')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('nothing animates on first render', () => {
    const { container } = board()
    expect(container.querySelector('[class*="rise"], [class*="anim"], [class*="fade"]')).toBeNull()
  })
})
