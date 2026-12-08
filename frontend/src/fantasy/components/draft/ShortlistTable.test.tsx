import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CandidateView } from '../../api/types'
import { useDraftStore } from '../../store/draftStore'
import { makeCandidate, makeRec, makeState } from '../../test/fixtures'
import { makePlayer } from '../../test/seasonFixtures'
import { ShortlistTable } from './ShortlistTable'

const state = makeState({ on_clock_manager_id: 'm06', picks_until_user_turn: 0, format_confirmed: true })
const commitPick = vi.fn()

beforeEach(() => {
  window.localStorage.removeItem('courtside.view.draft-shortlist')
  commitPick.mockReset()
  const rec = makeRec(state, [])
  const a = { ...makeCandidate('a', 'Alpha Guy'), tier: 1 }
  const b = { ...makeCandidate('b', 'Bravo Guy'), tier: 1 }
  const c = { ...makeCandidate('c', 'Charlie Guy'), tier: 2 }
  useDraftStore.setState({
    state,
    rec: { ...rec, highlighted: a, shortlist: [a, b, c] },
    recStatus: 'ready',
    pendingCommit: null,
    previewPlayerId: null,
    previewCandidate: null,
    refineJob: null,
    refineResult: null,
    compareIds: [],
    commitPick,
    playersStatus: 'ready',
    setPreview: (id: string | null, cand: CandidateView | null = null) => useDraftStore.setState({ previewPlayerId: id, previewCandidate: cand }),
    players: {
      a: { ...makePlayer('a', 'Alpha Guy'), ovr: 90 },
      b: { ...makePlayer('b', 'Bravo Guy'), ovr: 84 },
      c: { ...makePlayer('c', 'Charlie Guy'), ovr: 77 },
    },
  })
})

afterEach(() => window.localStorage.removeItem('courtside.view.draft-shortlist'))

describe('ShortlistTable', () => {
  it('list is the default during a draft', () => {
    render(<ShortlistTable />)
    expect(screen.getByTestId('shortlist-table')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('cards view previews a player in the hero instead of drafting', () => {
    render(<ShortlistTable />)
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }))
    const grid = screen.getByRole('list', { name: 'Recommendations' })
    const cards = within(grid).getAllByRole('button')
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual([
      'Alpha Guy, Fantasy OVR 90, Diamond',
      'Bravo Guy, Fantasy OVR 84, Ruby',
      'Charlie Guy, Fantasy OVR 77, Sapphire',
    ])
    fireEvent.click(cards[1])
    expect(useDraftStore.getState().previewPlayerId).toBe('b')
    expect(commitPick).not.toHaveBeenCalled()
    expect(screen.queryByTestId('shortlist-table')).toBeNull()
    cleanup()
    render(<ShortlistTable />)
    expect(screen.getByRole('list', { name: 'Recommendations' })).toBeInTheDocument()
  })

  it('pressing the previewed card again clears the preview', () => {
    render(<ShortlistTable />)
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }))
    const card = () => within(screen.getByRole('list', { name: 'Recommendations' })).getAllByRole('button')[1]
    fireEvent.click(card())
    expect(card()).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(card())
    expect(useDraftStore.getState().previewPlayerId).toBeNull()
    expect(card()).toHaveAttribute('aria-pressed', 'false')
  })

  it('tags cards in the same draft tier as the top pick', () => {
    window.localStorage.setItem('courtside.view.draft-shortlist', 'cards')
    render(<ShortlistTable />)
    const grid = screen.getByRole('list', { name: 'Recommendations' })
    const items = within(grid).getAllByRole('listitem')
    expect(items[1]).toHaveTextContent('same tier')
    expect(items[2]).not.toHaveTextContent('same tier')
  })

  it('cards view still shows a candidate the player index does not have', () => {
    window.localStorage.setItem('courtside.view.draft-shortlist', 'cards')
    useDraftStore.setState({ players: {} })
    render(<ShortlistTable />)
    const grid = screen.getByRole('list', { name: 'Recommendations' })
    expect(within(grid).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Alpha Guy, Fantasy OVR, Unrated',
      'Bravo Guy, Fantasy OVR, Unrated',
      'Charlie Guy, Fantasy OVR, Unrated',
    ])
  })
})
