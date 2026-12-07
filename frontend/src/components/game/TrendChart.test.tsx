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
    expect(container.querySelectorAll('circle.gx-trend-dot')).toHaveLength(1)
  })
})
