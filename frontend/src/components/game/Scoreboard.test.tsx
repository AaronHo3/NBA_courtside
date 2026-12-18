import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Scoreboard, type ScoreboardProps } from './Scoreboard'

const base: ScoreboardProps = {
  left: { label: 'You', score: 2 },
  right: { label: 'Alex Frey', score: 6 },
  center: 'WEEK 7',
  centerSub: 'day 4 / 7',
  highlight: 'left',
  rows: [
    { key: 'blk', label: 'BLK', left: '6', right: '17', leader: 'right' },
    { key: '3pm', label: '3PM', left: '35', right: '27', leader: 'left', close: true },
    { key: 'ft', label: 'FT%', left: '.750', right: '.750', leader: 'tie' },
  ],
  footer: 'projected: 89% to lose, 5.9–2.1',
}

function rowNamed(name: string): HTMLElement {
  return screen.getByRole('row', { name: new RegExp(name) })
}

describe('Scoreboard', () => {
  it('leader colours: the leader cell is teal, the trailer coral, a tie neither', () => {
    render(<Scoreboard {...base} />)
    const three = within(rowNamed('3PM')).getAllByRole('cell')
    expect(three[0]).toHaveClass('gx-lead')
    expect(three[1]).toHaveClass('gx-trail')
    const blk = within(rowNamed('BLK')).getAllByRole('cell')
    expect(blk[0]).toHaveClass('gx-trail')
    expect(blk[1]).toHaveClass('gx-lead')
    const ft = within(rowNamed('FT%')).getAllByRole('cell')
    for (const td of ft) {
      expect(td).not.toHaveClass('gx-lead')
      expect(td).not.toHaveClass('gx-trail')
    }
  })

  it('says who leads in text, not only colour', () => {
    render(<Scoreboard {...base} />)
    const blk = within(rowNamed('BLK')).getAllByRole('cell')
    expect(blk[1]).toHaveTextContent(/17.*leads/)
    expect(blk[0]).not.toHaveTextContent(/leads/)
    expect(rowNamed('FT%')).toHaveTextContent(/tied/)
  })

  it('close marker: close:true renders the text "close"', () => {
    render(<Scoreboard {...base} />)
    expect(screen.getByText('close')).toBeInTheDocument()
    expect(within(rowNamed('3PM')).getByText('close')).toBeInTheDocument()
    expect(within(rowNamed('BLK')).queryByText('close')).toBeNull()
  })

  it('bye: right=null renders "bye" and no right score', () => {
    const { container } = render(<Scoreboard {...base} right={null} rows={undefined} />)
    expect(screen.getByText('bye')).toBeInTheDocument()
    expect(container.querySelectorAll('.gx-board-score')).toHaveLength(1)
    expect(screen.getByRole('group', { name: 'WEEK 7: You 2, bye' })).toBeInTheDocument()
  })

  it('bye week board: a null score shows the name with no digit', () => {
    const { container } = render(<Scoreboard {...base} left={{ label: 'You', score: null }} right={null} centerSub="bye week" rows={undefined} footer={undefined} />)
    expect(container.querySelectorAll('.gx-board-score')).toHaveLength(0)
    expect(container.querySelector('.gx-board-sub')).toHaveTextContent('bye week')
    expect(screen.getByRole('group', { name: 'WEEK 7: You, bye' })).toBeInTheDocument()
    expect(container.querySelector('.gx-board-foot')).toBeNull()
  })

  it('no fade on mount, fade on change', () => {
    const { container, rerender } = render(<Scoreboard {...base} />)
    expect(container.querySelector('.gx-digits--changed')).toBeNull()
    rerender(<Scoreboard {...base} />)
    expect(container.querySelector('.gx-digits--changed')).toBeNull()
    rerender(<Scoreboard {...base} left={{ label: 'You', score: 3 }} />)
    const changed = container.querySelectorAll('.gx-digits--changed')
    expect(changed).toHaveLength(1)
    expect(changed[0]).toHaveTextContent('3')
  })

  it('replays the fade on every change', () => {
    const { container, rerender } = render(<Scoreboard {...base} left={{ label: 'You', score: 3 }} />)
    expect(container.querySelector('.gx-digits--changed')).toBeNull()
    rerender(<Scoreboard {...base} left={{ label: 'You', score: 4 }} />)
    const first = container.querySelector('.gx-digits--changed')
    expect(first).toHaveTextContent('4')
    rerender(<Scoreboard {...base} left={{ label: 'You', score: 5 }} />)
    const second = container.querySelector('.gx-digits--changed')
    expect(second).toHaveTextContent('5')
    // a new element each change, so the CSS animation starts again
    expect(second).not.toBe(first)
  })

  it('tolerates a NaN score', () => {
    const { container, rerender } = render(<Scoreboard {...base} left={{ label: 'You', score: Number.NaN }} />)
    expect(container.querySelectorAll('.gx-board-score')).toHaveLength(2)
    rerender(<Scoreboard {...base} left={{ label: 'You', score: Number.NaN }} />)
    expect(container.querySelector('.gx-digits--changed')).toBeNull()
    for (const score of container.querySelectorAll('.gx-board-score')) {
      expect(score).not.toHaveClass('gx-lead')
      expect(score).not.toHaveClass('gx-trail')
    }
  })

  it('glow only here: the score elements and the centre label have gx-glow', () => {
    const { container } = render(<Scoreboard {...base} />)
    const scores = container.querySelectorAll('.gx-board-score')
    expect(scores).toHaveLength(2)
    for (const score of scores) expect(score).toHaveClass('gx-glow', 'gx-digits')
    expect(screen.getByText('WEEK 7')).toHaveClass('gx-glow')
    expect(screen.getByText('day 4 / 7')).not.toHaveClass('gx-glow')
    const glowing = container.querySelectorAll('.gx-glow')
    expect(glowing).toHaveLength(3)
  })

  it('colours the leading score teal and the trailing score coral, neutral when tied', () => {
    const { container, rerender } = render(<Scoreboard {...base} />)
    const [left, right] = container.querySelectorAll('.gx-board-score')
    expect(left).toHaveClass('gx-trail')
    expect(right).toHaveClass('gx-lead')
    rerender(<Scoreboard {...base} left={{ label: 'You', score: 6 }} />)
    for (const score of container.querySelectorAll('.gx-board-score')) {
      expect(score).not.toHaveClass('gx-lead')
      expect(score).not.toHaveClass('gx-trail')
    }
  })

  it('is a labelled group when not interactive, with a real category table', () => {
    render(<Scoreboard {...base} />)
    expect(screen.getByRole('group', { name: 'WEEK 7: You 2, Alex Frey 6' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: /BLK/ })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'You' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Alex Frey' })).toBeInTheDocument()
  })

  it('shows the centre sub label and the footer', () => {
    render(<Scoreboard {...base} />)
    expect(screen.getByText('day 4 / 7')).toBeInTheDocument()
    expect(screen.getByText('projected: 89% to lose, 5.9–2.1')).toBeInTheDocument()
  })

  it('marks the user side', () => {
    const { container } = render(<Scoreboard {...base} highlight="right" />)
    const sides = container.querySelectorAll('.gx-board-side')
    expect(sides[0]).not.toHaveClass('gx-board-side--you')
    expect(sides[1]).toHaveClass('gx-board-side--you')
  })

  it('opens from a button named after the contest', async () => {
    const onOpen = vi.fn()
    render(<Scoreboard {...base} onOpen={onOpen} />)
    await userEvent.click(screen.getByRole('button', { name: 'WEEK 7: You 2, Alex Frey 6' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('renders the tile variant', () => {
    const { container } = render(<Scoreboard {...base} variant="tile" />)
    expect(container.firstElementChild).toHaveClass('gx-board', 'gx-board--tile')
  })

  it('defaults to the jumbotron variant', () => {
    const { container } = render(<Scoreboard {...base} />)
    expect(container.firstElementChild).toHaveClass('gx-board', 'gx-board--jumbotron')
  })

  it('nine categories: every category gets its own column, in order, none collapsed', () => {
    const cats = ['PTS', 'REB', 'AST', 'STL', 'BLK', '3PM', 'FG%', 'FT%', 'TO']
    const rows = cats.map((c, i) => ({ key: c, label: c, left: String(10 + i), right: String(20 - i), leader: c === 'TO' ? ('left' as const) : ('right' as const) }))
    const { container } = render(<Scoreboard {...base} rows={rows} />)
    const placed = [...container.querySelectorAll<HTMLElement>('.gx-board-rows tbody tr')].map((tr) => tr.style.getPropertyValue('--gx-col'))
    expect(placed).toEqual(cats.map((_, i) => String(i + 2)))
    // turnovers: the caller decides lower is better, the board shows that side leading
    expect(within(rowNamed('TO')).getAllByRole('cell')[0]).toHaveClass('gx-lead')
  })
})

