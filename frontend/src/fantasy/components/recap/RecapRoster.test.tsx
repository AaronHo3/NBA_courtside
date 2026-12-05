import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DraftStateView } from '../../api/types'
import { useDraftStore } from '../../store/draftStore'
import { makeState } from '../../test/fixtures'
import { makePlayer } from '../../test/seasonFixtures'
import { RecapRoster } from './RecapRoster'

const base = makeState({ is_complete: true })
const uid = base.league.user_manager_id
const pick = (overall: number, player_id: string, is_keeper = false) => ({ overall, manager_id: uid, player_id, is_keeper, source: 'manual', seq: overall })

function seed(patch: Partial<DraftStateView> = {}) {
  const state = {
    ...base,
    // recorded out of pick order on purpose
    picks: [pick(19, 'p1'), pick(6, 'p2', true), pick(30, 'p3')],
    rosters: { ...base.rosters, [uid]: ['p1', 'p2', 'p3'] },
    ...patch,
  } as DraftStateView
  useDraftStore.setState({
    state,
    playersStatus: 'ready',
    players: {
      p1: { ...makePlayer('p1', 'One Guy'), ovr: 70 },
      p2: { ...makePlayer('p2', 'Two Guy'), ovr: 91 },
      p3: { ...makePlayer('p3', 'Three Guy'), ovr: 80 },
      p4: { ...makePlayer('p4', 'Four Guy'), ovr: 66 },
    },
  })
}

const original = window.matchMedia
function reducedMotion(on: boolean) {
  window.matchMedia = ((query: string) => ({ matches: on && query.includes('reduce'), media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia
}

beforeEach(() => reducedMotion(false))
afterEach(() => {
  window.matchMedia = original
})

const cards = () => within(screen.getByRole('list', { name: 'My final roster' })).getAllByRole('button')

describe('RecapRoster', () => {
  it('lists my drafted players in pick order with their pick tag', () => {
    seed()
    render(<RecapRoster managerId={uid} />)
    expect(cards().map((c) => c.getAttribute('aria-label'))).toEqual([
      'Two Guy, Fantasy OVR 91, Diamond',
      'One Guy, Fantasy OVR 70, Emerald',
      'Three Guy, Fantasy OVR 80, Ruby',
    ])
    expect(cards()[0]).toHaveAccessibleDescription(/R1 · #6 · keeper/)
    expect(cards()[1]).toHaveAccessibleDescription(/R2 · #19/)
  })

  it('roster moves', () => {
    seed({ has_roster_moves: true, current_rosters: { ...base.current_rosters, [uid]: ['p4', 'p2', 'p1'] } })
    render(<RecapRoster managerId={uid} />)
    const names = cards().map((c) => c.getAttribute('aria-label') ?? '')
    expect(names).toHaveLength(3)
    expect(names.some((n) => n.startsWith('Three Guy'))).toBe(false)
    expect(names[2]).toMatch(/^Four Guy/)
    expect(cards()[2]).toHaveAccessibleDescription(/added/)
  })

  it('keeps a pickup the snapshot does not know, tagged added', () => {
    seed({ has_roster_moves: true, current_rosters: { ...base.current_rosters, [uid]: ['p2', 'espn:9'] } })
    render(<RecapRoster managerId={uid} />)
    const last = cards()[cards().length - 1]
    expect(last).toHaveAccessibleName('espn:9, Fantasy OVR, Unrated')
    expect(last).toHaveAccessibleDescription(/added/)
  })

  it('says players are loading rather than "No players yet"', () => {
    seed()
    useDraftStore.setState({ players: {}, playersStatus: 'loading' })
    render(<RecapRoster managerId={uid} />)
    expect(screen.getByText('Loading players…')).toBeInTheDocument()
  })

  it('reveal', () => {
    seed()
    render(<RecapRoster managerId={uid} />)
    const grid = () => screen.getByRole('list', { name: 'My final roster' })
    expect(grid()).not.toHaveClass('gx-grid--reveal')
    fireEvent.click(screen.getByRole('button', { name: 'Reveal in pick order' }))
    expect(grid()).toHaveClass('gx-grid--reveal')
    const first = grid()
    fireEvent.click(screen.getByRole('button', { name: 'Reveal in pick order' }))
    // a second press remounts the grid, restarting the CSS animation instead of stacking it
    expect(grid()).not.toBe(first)
    expect(grid()).toHaveClass('gx-grid--reveal')
  })

  it('does not reveal under reduced motion', () => {
    reducedMotion(true)
    seed()
    render(<RecapRoster managerId={uid} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reveal in pick order' }))
    expect(screen.getByRole('list', { name: 'My final roster' })).not.toHaveClass('gx-grid--reveal')
  })

  it('shows no reveal button with an empty roster', () => {
    seed({ picks: [], rosters: { ...base.rosters, [uid]: [] } })
    render(<RecapRoster managerId={uid} />)
    expect(screen.queryByRole('button', { name: 'Reveal in pick order' })).toBeNull()
  })
})
