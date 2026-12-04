import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Leaderboard, type LeaderRow } from './Leaderboard'

const rows: LeaderRow[] = [
  { id: 'a', rank: 1, name: 'Manager 02', value: '5.9', movement: 1 },
  { id: 'b', rank: 2, name: 'Manager 07', value: '5.1', movement: -2 },
  { id: 'c', rank: 3, name: 'Hoop Dreams', value: '4.8', movement: 0, mine: true },
  { id: 'd', rank: 4, name: 'Manager 11', value: '4.0' },
]

function rowOf(name: string): HTMLElement {
  return screen.getByText(name).closest('tr') as HTMLElement
}

describe('Leaderboard', () => {
  it('movement arrows and text', () => {
    render(<Leaderboard rows={rows} valueLabel="Cats" caption="Standings" />)
    expect(screen.getByRole('table', { name: 'Standings' })).toBeInTheDocument()
    const up = within(rowOf('Manager 02')).getByText('▲1')
    expect(up).toHaveClass('gx-lead')
    expect(within(rowOf('Manager 02')).getByText('up 1')).toBeInTheDocument()
    const down = within(rowOf('Manager 07')).getByText('▼2')
    expect(down).toHaveClass('gx-trail')
    expect(within(rowOf('Manager 07')).getByText('down 2')).toBeInTheDocument()
    expect(within(rowOf('Hoop Dreams')).getByText('·')).toBeInTheDocument()
    expect(within(rowOf('Hoop Dreams')).getByText('no change')).toBeInTheDocument()
    expect(within(rowOf('Manager 11')).getByText('·')).toBeInTheDocument()
  })

  it('mine highlighted', () => {
    render(<Leaderboard rows={rows} valueLabel="Cats" caption="Standings" />)
    const mine = rowOf('Hoop Dreams')
    expect(mine).toHaveClass('gx-lb__row--mine')
    expect(mine).toHaveAttribute('aria-current', 'true')
    expect(within(mine).getByText('(you)')).toBeInTheDocument()
    const other = rowOf('Manager 02')
    expect(other).not.toHaveClass('gx-lb__row--mine')
    expect(other).not.toHaveAttribute('aria-current')
  })

  it('select by row button', async () => {
    const onSelect = vi.fn()
    render(<Leaderboard rows={rows} valueLabel="Cats" caption="Standings" onSelect={onSelect} />)
    await userEvent.click(screen.getByRole('button', { name: 'Manager 07' }))
    expect(onSelect).toHaveBeenCalledWith('b')
    expect(screen.getByRole('button', { name: /Hoop Dreams/ })).toBeInTheDocument()
  })

  it('no buttons without onSelect', () => {
    render(<Leaderboard rows={rows} valueLabel="Cats" caption="Standings" />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
