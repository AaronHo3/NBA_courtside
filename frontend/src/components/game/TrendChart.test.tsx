import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { TrendSeries } from './trends'
import { TrendChart } from './TrendChart'

const dates = ['2026-11-01', '2026-11-02', '2026-11-05']
const mk = (id: string, ovrs: number[]): TrendSeries => ({
  id,
  name: `Player ${id}`,
  team: null,
  positions: ['G'],
  points: ovrs.map((ovr, i) => ({ date: dates[i], ovr })),
})

describe('TrendChart', () => {
  it('draws one line per selected series and faint context lines', () => {
    const { container } = render(
      <TrendChart label="NBA OVR" dates={dates} series={[mk('a', [60, 62, 70]), mk('b', [80, 79, 75])]} context={[mk('c', [50, 55, 52])]} />,
    )
    expect(container.querySelectorAll('path.gx-trend-line')).toHaveLength(2)
    expect(container.querySelectorAll('path.gx-trend-context')).toHaveLength(1)
  })

  it('summarises the selection for screen readers', () => {
    render(<TrendChart label="NBA OVR" dates={dates} series={[mk('a', [60, 62, 70])]} />)
    expect(screen.getByRole('img', { name: 'NBA OVR over time for Player a (70)' })).toBeInTheDocument()
  })

  it('names each line with its description on hover', () => {
    const { container } = render(<TrendChart label="NBA OVR" dates={dates} series={[mk('a', [60, 62, 70])]} describe={(s) => `${s.name}: 1st of 3 G`} />)
    expect(container.querySelector('path.gx-trend-line title')?.textContent).toBe('Player a: 1st of 3 G')
  })

  it('draws tier floor gridlines with labels', () => {
    const { container } = render(<TrendChart label="NBA OVR" dates={dates} series={[mk('a', [60, 62, 70])]} />)
    const labels = [...container.querySelectorAll('.gx-trend-grid text')].map((t) => t.textContent)
    expect(labels).toEqual(expect.arrayContaining(['50', '60', '70', '90', '95']))
  })

  it('a single date still renders a point, not NaN', () => {
    const { container } = render(<TrendChart label="NBA OVR" dates={['2026-11-01']} series={[mk('a', [60])]} />)
    expect(container.innerHTML).not.toContain('NaN')
    expect(container.querySelectorAll('.gx-trend-mark')).toHaveLength(1)
  })

  it('colour and marker follow the slot, not the drawing order', () => {
    const slots: Record<string, number> = { a: 0, b: 1 }
    const { container } = render(<TrendChart label="NBA OVR" dates={dates} series={[mk('b', [80, 79, 75]), mk('a', [60, 62, 70])]} slotOf={(s) => slots[s.id]} />)
    const lines = [...container.querySelectorAll('path.gx-trend-line')]
    expect(lines[0]).toHaveClass('gx-trend-c1')
    expect(lines[1]).toHaveClass('gx-trend-c0')
    const marks = [...container.querySelectorAll('.gx-trend-mark')].map((m) => m.getAttribute('data-shape'))
    expect(marks).toEqual(['square', 'circle'])
  })

  it('every selected line ends in a marker with a distinct shape', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => mk(id, [60 + i, 61 + i, 62 + i]))
    const { container } = render(<TrendChart label="NBA OVR" dates={dates} series={six} />)
    const shapes = [...container.querySelectorAll('.gx-trend-mark')].map((m) => m.getAttribute('data-shape'))
    expect(new Set(shapes).size).toBe(6)
  })

  it('names up to four lines at their ends', () => {
    const four = ['a', 'b', 'c', 'd'].map((id, i) => mk(id, [60, 61, 62 + i * 8]))
    const { container } = render(<TrendChart label="NBA OVR" dates={dates} series={four} />)
    expect([...container.querySelectorAll('text.gx-trend-label')].map((t) => t.textContent)).toEqual(['Player a', 'Player b', 'Player c', 'Player d'])
    const five = [...four, mk('e', [50, 50, 50])]
    const { container: c5 } = render(<TrendChart label="NBA OVR" dates={dates} series={five} />)
    expect(c5.querySelectorAll('text.gx-trend-label')).toHaveLength(0)
  })

  it('end labels of lines that finish together do not overlap', () => {
    const { container } = render(<TrendChart label="NBA OVR" dates={dates} series={[mk('a', [60, 62, 70]), mk('b', [80, 79, 70])]} />)
    const ys = [...container.querySelectorAll('text.gx-trend-label')].map((t) => Number(t.getAttribute('y')))
    expect(Math.abs(ys[0] - ys[1])).toBeGreaterThanOrEqual(12)
  })
})
