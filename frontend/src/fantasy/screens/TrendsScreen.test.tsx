import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TrendsResponse } from '../api/types'
import { useDraftStore } from '../store/draftStore'
import { makeState } from '../test/fixtures'
import { TrendsScreen } from './TrendsScreen'

let response: TrendsResponse
vi.mock('../api/client', async (orig) => {
  const real = await orig<typeof import('../api/client')>()
  return { ...real, api: new Proxy({}, { get: (_t, name) => async () => (name === 'seasonTrends' ? response : null) }) }
})

const D = ['2026-10-20', '2026-11-20', '2026-11-30', '2026-12-06']
const series = (id: string, name: string, positions: string[], ovrs: number[]) => ({
  player_id: id, name, team: 'BOS', positions, points: ovrs.map((ovr, i) => ({ date: D[i], ovr })),
})
const make = (over: Partial<TrendsResponse> = {}): TrendsResponse => ({
  dates: D,
  series: [series('a', 'Riser Guard', ['PG', 'SG'], [60, 61, 62, 70]), series('b', 'Faller Big', ['C'], [80, 80, 80, 74])],
  source: 'derived:fantasy-ovr-trend', fetched_at: '2026-12-06T10:00:00+00:00', is_demo: false, overrides: 0, reason: null, ...over,
})

beforeEach(() => {
  response = make()
  useDraftStore.setState({ sessionId: 's1', state: makeState({ is_complete: true }) })
})

describe('TrendsScreen', () => {
  it('renders the board with the Fantasy OVR label', async () => {
    render(<TrendsScreen />)
    expect(await screen.findByRole('list', { name: 'Risers' })).toHaveTextContent('Riser Guard')
    expect(screen.getByRole('list', { name: 'Fallers' })).toHaveTextContent('Faller Big')
    expect(screen.getByRole('columnheader', { name: 'Fantasy OVR' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'PG' })).toBeInTheDocument()
  })

  it('labels a demo league', async () => {
    response = make({ is_demo: true, source: 'demo' })
    render(<TrendsScreen />)
    expect(await screen.findByText(/Demo league: synthetic game logs/)).toBeInTheDocument()
  })

  it('notes overrides only when there are some', async () => {
    render(<TrendsScreen />)
    await screen.findByRole('list', { name: 'Risers' })
    expect(screen.queryByText(/Uses the minutes overrides set today for every date\./)).toBeNull()
    response = make({ overrides: 2 })
    render(<TrendsScreen />)
    expect(await screen.findByText(/Uses the minutes overrides set today for every date\./)).toBeInTheDocument()
  })

  it('empty state when no logs are stored', async () => {
    response = make({ series: [], dates: [], reason: 'no game logs stored yet' })
    render(<TrendsScreen />)
    expect(await screen.findByText('No game logs stored yet — refresh game logs on My league.')).toBeInTheDocument()
  })

  it('demo league empty state does not ask for a refresh', async () => {
    response = make({ series: [], dates: [], reason: 'no game logs stored yet', is_demo: true })
    render(<TrendsScreen />)
    expect(await screen.findByText('The demo league has no game days yet.')).toBeInTheDocument()
    expect(screen.queryByText(/refresh game logs/)).toBeNull()
  })

  it('switching league never shows the previous league\'s board', async () => {
    render(<TrendsScreen />)
    await screen.findByRole('list', { name: 'Risers' })
    response = new Promise<TrendsResponse>(() => {}) as unknown as TrendsResponse
    act(() => useDraftStore.setState({ sessionId: 's2' }))
    expect(screen.queryByText('Riser Guard')).toBeNull()
    expect(screen.getByText('Rebuilding the season')).toBeInTheDocument()
  })

  it('waits for the draft to finish', () => {
    useDraftStore.setState({ sessionId: 's1', state: makeState({ is_complete: false }) })
    render(<TrendsScreen />)
    expect(screen.getByText(/once the draft is complete/)).toBeInTheDocument()
  })
})
