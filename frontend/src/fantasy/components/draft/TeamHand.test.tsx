import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useDraftStore } from '../../store/draftStore'
import { makePlayer } from '../../test/seasonFixtures'
import { addedLine } from '../../lib/addedLine'
import { TeamHand } from './TeamHand'

beforeEach(() => {
  useDraftStore.setState({
    players: { a: { ...makePlayer('a', 'Alpha Guy'), ovr: 81 }, b: { ...makePlayer('b', 'Bravo Guy'), ovr: 66 } },
  })
})

describe('TeamHand', () => {
  it('renders one mini card per known id, in order, and skips unknown ids', () => {
    const onOpen = vi.fn()
    render(<TeamHand ids={['a', 'zz', 'b']} label="Team A roster" onOpen={onOpen} />)
    const list = screen.getByRole('list', { name: 'Team A roster' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Alpha Guy')
    expect(items[1]).toHaveTextContent('Bravo Guy')
    fireEvent.click(within(items[1]).getByRole('button'))
    expect(onOpen).toHaveBeenCalledWith('b')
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
