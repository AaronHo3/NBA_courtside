import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useDraftStore } from '../../store/draftStore'
import { makePlayer } from '../../test/seasonFixtures'
import { addedLine } from '../../lib/addedLine'
import { TeamHand } from './TeamHand'

beforeEach(() => {
  useDraftStore.setState({
    playersStatus: 'ready',
    players: { a: { ...makePlayer('a', 'Alpha Guy'), ovr: 81 }, b: { ...makePlayer('b', 'Bravo Guy'), ovr: 66 } },
  })
})

describe('TeamHand', () => {
  it('renders one mini card per id, in order; an id the store does not know gets an unrated card', () => {
    const onOpen = vi.fn()
    render(<TeamHand ids={['a', 'espn:44', 'b']} label="Team A roster" onOpen={onOpen} />)
    const list = screen.getByRole('list', { name: 'Team A roster' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveTextContent('Alpha Guy')
    expect(within(items[1]).getByRole('button')).toHaveAccessibleName('espn:44, Fantasy OVR, Unrated')
    expect(items[2]).toHaveTextContent('Bravo Guy')
    fireEvent.click(within(items[2]).getByRole('button'))
    expect(onOpen).toHaveBeenCalledWith('b')
  })

  it('says players are loading instead of drawing placeholder cards', () => {
    useDraftStore.setState({ players: {}, playersStatus: 'loading' })
    render(<TeamHand ids={['a', 'b']} label="Team A roster" onOpen={vi.fn()} />)
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.getByText('Loading players…')).toBeInTheDocument()
  })
})

describe('addedLine', () => {
  it('addedLine names players added after the draft with their week', () => {
    const nameOf = (id: string) => (id === 'c' ? 'C Guy' : id)
    expect(addedLine(['a', 'c'], ['a'], nameOf, () => 3)).toBe('Added after the draft: C Guy (wk 3)')
    expect(addedLine(['a', 'c'], ['a'], nameOf, () => null)).toBe('Added after the draft: C Guy')
    expect(addedLine(['a'], ['a'], nameOf, () => 3)).toBeNull()
  })
})
