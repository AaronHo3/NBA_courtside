import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { EventFeed, type FeedItem } from './EventFeed'

const items: FeedItem[] = [
  { id: 'a', stamp: 'Q1 11:42', text: 'Tatum 3PT jump shot', score: '0–3', flag: 'video' },
  { id: 'b', stamp: 'Q1 11:20', text: 'Rebound (dup)', muted: true },
]

describe('EventFeed', () => {
  it('renders items in order with stamp, text and score', () => {
    render(<EventFeed items={items} label="Play-by-play" selectedId={null} onSelect={() => {}} empty="No events" />)
    const li = within(screen.getByRole('list', { name: 'Play-by-play' })).getAllByRole('listitem')
    expect(li).toHaveLength(2)
    expect(li[0]).toHaveTextContent('Q1 11:42')
    expect(li[0]).toHaveTextContent('Tatum 3PT jump shot')
    expect(li[0]).toHaveTextContent('0–3')
    expect(li[0]).toHaveTextContent('video')
    expect(li[1]).toHaveTextContent('Rebound (dup)')
  })

  it('feed keeps paging and selection', () => {
    const onSelect = vi.fn()
    render(<EventFeed items={items} label="Play-by-play" selectedId="b" onSelect={onSelect} empty="No events" />)
    const buttons = screen.getAllByRole('button')
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false')
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(buttons[0])
    expect(onSelect).toHaveBeenCalledWith('a')
  })

  it('muted items carry the muted class', () => {
    render(<EventFeed items={items} label="Play-by-play" selectedId={null} onSelect={() => {}} empty="No events" />)
    expect(screen.getAllByRole('listitem')[1]).toHaveClass('gx-feed-item--muted')
  })

  it('empty message when no items', () => {
    render(<EventFeed items={[]} label="Play-by-play" selectedId={null} onSelect={() => {}} empty="No events match." />)
    expect(screen.getByText('No events match.')).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('no animation classes on first render', () => {
    const { container } = render(<EventFeed items={items} label="Play-by-play" selectedId={null} onSelect={() => {}} empty="No events" />)
    expect(container.innerHTML).not.toMatch(/--live|--enter|animate/)
  })
})
