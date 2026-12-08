import { describe, expect, it } from 'vitest'
import { assignSlots, movers, ordinal, positionRank, rankLabel, spreadLabels, tableRows, type TrendSeries, windowChange, windowStart } from './trends'

function s(id: string, positions: string[], points: Array<[string, number]>): TrendSeries {
  return { id, name: `Player ${id}`, team: 'AAA', positions, points: points.map(([date, ovr]) => ({ date, ovr })) }
}

const LATEST = '2026-12-06'

describe('windowStart', () => {
  it('counts back from the latest date', () => {
    expect(windowStart('7d', LATEST)).toBe('2026-11-29')
    expect(windowStart('30d', LATEST)).toBe('2026-11-06')
    expect(windowStart('season', LATEST)).toBeNull()
  })
})

describe('windowChange', () => {
  it('7d uses last point on or before start', () => {
    const a = s('a', ['G'], [['2026-11-27', 70], ['2026-11-28', 72], ['2026-12-01', 75], [LATEST, 78]])
    expect(windowChange(a, '7d', LATEST)).toEqual({ from: 72, to: 78, delta: 6 })
  })
  it('season starts at the first point', () => {
    const a = s('a', ['G'], [['2026-11-01', 60], [LATEST, 66]])
    expect(windowChange(a, 'season', LATEST)).toEqual({ from: 60, to: 66, delta: 6 })
  })
  it('window before first point marks new', () => {
    const a = s('a', ['G'], [['2026-12-03', 60], [LATEST, 66]])
    expect(windowChange(a, '7d', LATEST)).toBe('new')
  })
  it('no point on the latest date is null', () => {
    const a = s('a', ['G'], [['2026-11-01', 60], ['2026-12-01', 62]])
    expect(windowChange(a, '7d', LATEST)).toBeNull()
  })
})

describe('ordinal and rankLabel', () => {
  it('ordinal 11th 12th 13th 21st 22nd', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th',
    ])
  })
  it('reads "4th of 62 F"', () => {
    expect(rankLabel({ rank: 4, of: 62 }, 'F')).toBe('4th of 62 F')
    expect(rankLabel({ rank: 1, of: 400 }, null)).toBe('1st of 400')
  })
})

describe('positionRank', () => {
  const all = [
    s('a', ['G'], [[LATEST, 90]]),
    s('b', ['G', 'F'], [[LATEST, 85]]),
    s('c', ['G'], [[LATEST, 85]]),
    s('d', ['F'], [[LATEST, 99]]),
    s('e', ['G'], [['2026-12-01', 95]]),
  ]
  it('ties share the better rank', () => {
    expect(positionRank(all, 'b', 'G', LATEST)).toEqual({ rank: 2, of: 3 })
    expect(positionRank(all, 'c', 'G', LATEST)).toEqual({ rank: 2, of: 3 })
  })
  it('position filter restricts pool; null is everyone on the latest date', () => {
    expect(positionRank(all, 'b', 'F', LATEST)).toEqual({ rank: 2, of: 2 })
    expect(positionRank(all, 'a', null, LATEST)).toEqual({ rank: 2, of: 4 })
  })
  it('a player outside the position or without a latest point has no rank', () => {
    expect(positionRank(all, 'd', 'G', LATEST)).toBeNull()
    expect(positionRank(all, 'e', 'G', LATEST)).toBeNull()
  })
})

describe('movers', () => {
  const all = [
    s('up', ['G'], [['2026-11-20', 60], [LATEST, 70]]),
    s('up2', ['F'], [['2026-11-20', 60], [LATEST, 64]]),
    s('flat', ['G'], [['2026-11-20', 60], [LATEST, 60]]),
    s('down', ['G'], [['2026-11-20', 80], [LATEST, 71]]),
    s('fresh', ['G'], [['2026-12-04', 50], [LATEST, 90]]),
  ]
  it('splits risers and fallers, excludes zero and new', () => {
    const m = movers(all, '7d', LATEST, null)
    expect(m.risers.map((r) => r.series.id)).toEqual(['up', 'up2'])
    expect(m.fallers.map((r) => r.series.id)).toEqual(['down'])
    expect(m.fallers[0].delta).toBe(-9)
  })
  it('position filter restricts pool', () => {
    const m = movers(all, '7d', LATEST, 'F')
    expect(m.risers.map((r) => r.series.id)).toEqual(['up2'])
    expect(m.fallers).toEqual([])
  })
  it('ties break by higher OVR then name', () => {
    const tied = [s('x', ['G'], [['2026-11-20', 60], [LATEST, 65]]), s('y', ['G'], [['2026-11-20', 70], [LATEST, 75]])]
    expect(movers(tied, '7d', LATEST, null).risers.map((r) => r.series.id)).toEqual(['y', 'x'])
  })
  it('caps at n', () => {
    expect(movers(all, '7d', LATEST, null, 1).risers).toHaveLength(1)
  })
})

describe('tableRows', () => {
  const all = [
    s('a', ['G'], [['2026-11-20', 60], [LATEST, 70]]),
    s('b', ['F'], [['2026-11-20', 80], [LATEST, 96]]),
    s('gone', ['G'], [['2026-11-20', 80]]),
  ]
  it('sorted by OVR with tier, change and both ranks; only players on the latest date', () => {
    const rows = tableRows(all, '7d', LATEST, null)
    expect(rows.map((r) => r.series.id)).toEqual(['b', 'a'])
    expect(rows[0]).toMatchObject({ ovr: 96, tier: 'Pink Diamond', change: { delta: 16 }, rankAll: { rank: 1, of: 2 }, posLabel: 'F' })
    expect(rows[1].rankPos).toEqual({ rank: 1, of: 1 })
  })
  it('with a position filter the position rank is at that position', () => {
    const rows = tableRows(all, '7d', LATEST, 'G')
    expect(rows.map((r) => r.series.id)).toEqual(['a'])
    expect(rows[0].posLabel).toBe('G')
  })
})

describe('assignSlots', () => {
  it('keeps each player in its slot and gives a newcomer the lowest free one', () => {
    expect(assignSlots({}, ['a', 'b', 'c'])).toEqual({ a: 0, b: 1, c: 2 })
    expect(assignSlots({ a: 0, b: 1, c: 2 }, ['b', 'c'])).toEqual({ b: 1, c: 2 })
    expect(assignSlots({ b: 1, c: 2 }, ['b', 'c', 'd'])).toEqual({ b: 1, c: 2, d: 0 })
  })
})

describe('spreadLabels', () => {
  it('leaves well-separated labels where they are', () => {
    expect(spreadLabels([20, 80], 12, 0, 200)).toEqual([20, 80])
  })

  it('pushes colliding labels apart by at least the gap, keeping their order', () => {
    const ys = spreadLabels([50, 52, 51], 12, 0, 200)
    const sorted = [...ys].sort((a, b) => a - b)
    expect(sorted[1] - sorted[0]).toBeGreaterThanOrEqual(12)
    expect(sorted[2] - sorted[1]).toBeGreaterThanOrEqual(12)
    expect(ys[0]).toBeLessThan(ys[2])
    expect(ys[2]).toBeLessThan(ys[1])
  })

  it('stays inside the plot at the bottom edge', () => {
    const ys = spreadLabels([198, 199], 12, 0, 200)
    expect(Math.max(...ys)).toBeLessThanOrEqual(200)
    expect(Math.abs(ys[0] - ys[1])).toBeGreaterThanOrEqual(12)
  })
})
