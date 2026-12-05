import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useDraftStore } from '../store/draftStore'
import { makeState } from '../test/fixtures'
import { makePlayer } from '../test/seasonFixtures'
import { RecapScreen } from './RecapScreen'

vi.mock('../api/client', async (orig) => {
  const real = await orig<typeof import('../api/client')>()
  return { ...real, api: new Proxy({}, { get: () => async () => [] }) }
})

beforeEach(() => {
  window.localStorage.removeItem('courtside.view.recap-rosters')
  const state = makeState({ is_complete: true })
  const [m1, m2] = state.league.managers
  useDraftStore.setState({
    sessionId: 's1',
    stateStatus: 'ready',
    rec: null,
    state: { ...state, rosters: { ...state.rosters, [m1.id]: ['a'], [m2.id]: ['b'] } },
    players: { a: makePlayer('a', 'Alpha Guy'), b: makePlayer('b', 'Bravo Guy') },
  })
})

describe('RecapScreen', () => {
  it('final rosters default to cards and keep the table as the list', () => {
    render(<RecapScreen />)
    const { managers } = useDraftStore.getState().state!.league
    for (const m of managers) expect(screen.getByRole('list', { name: `${m.name} roster` })).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Rosters by manager' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByRole('table', { name: 'Rosters by manager' })).toBeInTheDocument()
  })

  it('styles my category profile as a stat sheet', () => {
    render(<RecapScreen />)
    expect(screen.getByRole('heading', { name: 'My category profile' }).closest('section')).toHaveClass('stat-sheet')
  })
})
