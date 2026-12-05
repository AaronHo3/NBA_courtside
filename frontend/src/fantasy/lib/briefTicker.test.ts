import { describe, expect, it, vi } from 'vitest'
import type { AlertView, BriefResponse } from '../api/types'
import { makePlayer } from '../test/seasonFixtures'
import { briefTickerItems } from './briefTicker'

describe('briefTickerItems', () => {
  it('lists alerts first, then injured players without an injury alert of their own', () => {
    const p1 = { ...makePlayer('p1', 'One'), injury_status: 'OUT' }
    const p2 = makePlayer('p2', 'Two')
    const p3 = { ...makePlayer('p3', 'Three'), injury_status: 'day-to-day' }
    const alerts = [
      { kind: 'injury', player: p1, message: 'One is out' },
      { kind: 'returned', player: p2, message: 'Two is back' },
    ] as unknown as AlertView[]
    const brief = { alerts, injured: [p1, p3] } as unknown as BriefResponse
    const open = vi.fn()
    const items = briefTickerItems(brief, open)
    expect(items.map((i) => i.kind)).toEqual(['OUT', 'BACK', 'DAY-TO-DAY'])
    items[1].onSelect?.()
    expect(open).toHaveBeenCalledWith('p2')
  })
})
