import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makePlayer } from '../../test/seasonFixtures'
import { FANTASY_RATING_HELP, FANTASY_RATING_LABEL, fantasyCardProps } from '../../lib/cardProps'
import { PlayerCardGrid } from './PlayerCardGrid'

const star = { ...makePlayer('a', 'Star Player'), ovr: 91, ovr_preseason: 88 }

describe('fantasyCardProps', () => {
  it('maps a player onto the shared card with the fantasy rating conventions', () => {
    expect(fantasyCardProps(star)).toEqual({
      name: 'Star Player',
      team: 'BOS',
      espnId: undefined,
      positions: ['PG', 'G'],
      ovr: 91,
      ratingLabel: FANTASY_RATING_LABEL,
      ratingHelp: FANTASY_RATING_HELP,
      preseasonOvr: 88,
    })
    expect(FANTASY_RATING_LABEL).toBe('Fantasy OVR')
  })

  it('uses the NBA headshot when the player has an NBA id, from the field or the copilot id', () => {
    const big = 'https://cdn.nba.com/headshots/nba/latest/1040x760/'
    expect(fantasyCardProps({ ...star, nba_id: 1628983 }).portraitSrc).toBe(`${big}1628983.png`)
    expect(fantasyCardProps({ ...star, player_id: 'nba:201939' }).portraitSrc).toBe(`${big}201939.png`)
    expect(fantasyCardProps(star).portraitSrc).toBeUndefined()
  })
})

describe('PlayerCardGrid', () => {
  it('renders one card per item in the order given, with owner and stats', () => {
    const items = [
      { player: star, owner: 'free agent', stats: [{ label: 'PTS', value: '22' }] },
      { player: { ...makePlayer('b', 'Second Guy'), ovr: 70 }, owner: 'yours', stats: [] },
    ]
    render(<PlayerCardGrid items={items} onOpen={() => {}} />)
    const cards = screen.getAllByRole('button')
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveAccessibleName(/Star Player/)
    expect(cards[1]).toHaveAccessibleName(/Second Guy/)
    expect(screen.getByText('BOS · PG/G · free agent')).toBeInTheDocument()
    expect(screen.getByText('22')).toBeInTheDocument()
  })

  it('opens the player by id', () => {
    const onOpen = vi.fn()
    render(<PlayerCardGrid items={[{ player: star, owner: 'yours', stats: [] }]} onOpen={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: /Star Player/ }))
    expect(onOpen).toHaveBeenCalledWith('a')
  })

  it('marks only the selected card pressed when a selection is given', () => {
    const items = [
      { player: star, owner: 'yours', stats: [] },
      { player: makePlayer('b', 'Second Guy'), owner: 'yours', stats: [] },
    ]
    render(<PlayerCardGrid items={items} onOpen={() => {}} selectedId="b" label="Cards" />)
    expect(screen.getByRole('button', { name: /Star Player/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: /Second Guy/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('uses real list elements, so list semantics survive in every browser', () => {
    render(<PlayerCardGrid items={[{ player: star, owner: 'yours', stats: [] }]} onOpen={() => {}} label="Cards" />)
    const list = screen.getByRole('list', { name: 'Cards' })
    expect(list.tagName).toBe('UL')
    expect(list.querySelector(':scope > li')).not.toBeNull()
  })
})
