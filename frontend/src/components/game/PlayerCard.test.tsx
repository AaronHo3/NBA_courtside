import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PlayerCard, type PlayerCardProps } from './PlayerCard'

// 84 is Ruby (80–84) on the shared tier scale; the Amethyst examples use 87.
const base: PlayerCardProps = {
  name: 'Aday Mara',
  team: 'OKC',
  espnId: null,
  positions: ['C'],
  ovr: 87,
  ratingLabel: 'Fantasy OVR',
  ratingHelp: 'Per-game value in this league, as a percentile of rosterable players.',
  owner: 'yours',
  stats: [
    { label: 'REB', value: '7.1' },
    { label: 'BLK', value: '1.7' },
    { label: 'FG%', value: '.644' },
  ],
  onOpen: () => {},
}

describe('PlayerCard', () => {
  it('has an accessible name with the player, rating and tier', () => {
    render(<PlayerCard {...base} />)
    expect(screen.getByRole('button', { name: /Aday Mara.*87.*Amethyst/ })).toBeInTheDocument()
  })

  it('shows the full card content', () => {
    render(<PlayerCard {...base} />)
    expect(screen.getByText('87')).toBeInTheDocument()
    expect(screen.getByText('Amethyst')).toBeInTheDocument()
    expect(screen.getByText('OKC · C · yours')).toBeInTheDocument()
    expect(screen.getByText('7.1')).toBeInTheDocument()
    expect(screen.getByText('FG%')).toBeInTheDocument()
  })

  it('renders unrated', () => {
    render(<PlayerCard {...base} ovr={null} />)
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText('Unrated')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Aday Mara.*Unrated/ })).toBeInTheDocument()
  })

  it('shows movement since preseason', () => {
    const { unmount } = render(<PlayerCard {...base} ovr={84} preseasonOvr={79} />)
    expect(screen.getByText('▲ 5 since preseason')).toHaveClass('gx-lead')
    unmount()
    const second = render(<PlayerCard {...base} ovr={84} preseasonOvr={86} />)
    expect(screen.getByText('▼ 2 since preseason')).toHaveClass('gx-trail')
    second.unmount()
    render(<PlayerCard {...base} ovr={84} />)
    expect(screen.queryByText(/since preseason/)).toBeNull()
  })

  it('hides stats in the mini size', () => {
    render(<PlayerCard {...base} size="mini" />)
    expect(screen.queryByText('7.1')).toBeNull()
    expect(screen.queryByText('REB')).toBeNull()
    expect(screen.getByText('Amethyst')).toBeInTheDocument()
  })

  it('mini cards show no markers or tags but keep them in the description', () => {
    render(<PlayerCard {...base} size="mini" accent="upgraded" tags={[{ text: 'added wk 2', tone: 'good' }]} />)
    expect(screen.queryByText('▲ upgraded')).toBeNull()
    expect(screen.queryByText('added wk 2')).toBeNull()
    const card = screen.getByRole('button', { name: /Amethyst/ })
    expect(card).toHaveAccessibleDescription(/upgraded.*added wk 2/)
  })

  it('shows at most three stats', () => {
    render(<PlayerCard {...base} stats={[...base.stats!, { label: 'PTS', value: '12.0' }]} />)
    expect(screen.queryByText('12.0')).toBeNull()
  })

  it('fires onOpen on click and Enter', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    render(<PlayerCard {...base} onOpen={onOpen} />)
    const card = screen.getByRole('button', { name: /Aday Mara/ })
    await user.click(card)
    expect(onOpen).toHaveBeenCalledTimes(1)
    card.focus()
    await user.keyboard('{Enter}')
    expect(onOpen).toHaveBeenCalledTimes(2)
  })

  it('puts the tier class on the root', () => {
    const { container } = render(<PlayerCard {...base} />)
    expect(container.firstChild).toHaveClass('gx-card', 'gx-card--full', 'gx-card--tier-amethyst')
  })

  it('explains the rating in a tooltip and a description', () => {
    render(<PlayerCard {...base} />)
    expect(screen.getByText('87')).toHaveAttribute('title', base.ratingHelp)
    expect(screen.getByRole('button', { name: /Aday Mara/ })).toHaveAccessibleDescription(/Fantasy OVR.*percentile of rosterable players/)
  })

  it('describes owner, stats, preseason change and demo to screen readers', () => {
    render(<PlayerCard {...base} ovr={84} preseasonOvr={79} demo />)
    const card = screen.getByRole('button', { name: 'Aday Mara, Fantasy OVR 84, Ruby' })
    expect(card).toHaveAccessibleDescription(
      'OKC · C · yours. REB 7.1, BLK 1.7, FG% .644. ▲ 5 since preseason. demo. Fantasy OVR: ' + base.ratingHelp,
    )
  })

  it('names an unrated card without repeating itself', () => {
    render(<PlayerCard {...base} ovr={null} />)
    expect(screen.getByRole('button', { name: 'Aday Mara, Fantasy OVR, Unrated' })).toBeInTheDocument()
  })

  it('shows the demo flag', () => {
    render(<PlayerCard {...base} demo />)
    expect(screen.getByText('demo')).toBeInTheDocument()
  })

  it('is a labelled group without onOpen', () => {
    render(<PlayerCard {...base} onOpen={undefined} />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByRole('group', { name: /Aday Mara.*87.*Amethyst/ })).toBeInTheDocument()
  })

  it('marks an upgraded card with text, not only colour', () => {
    render(<PlayerCard {...base} accent="upgraded" />)
    expect(screen.getByText('▲ upgraded')).toBeInTheDocument()
    expect(screen.getByRole('button').className).toContain('gx-card--upgraded')
  })

  it('marks a dimmed card with a text marker', () => {
    render(<PlayerCard {...base} accent="dimmed" />)
    expect(screen.queryByText('▲ upgraded')).toBeNull()
    expect(screen.getByText('▼ below expectation')).toBeInTheDocument()
    expect(screen.getByRole('button').className).toContain('gx-card--dimmed')
  })

  it('shows tags as text chips', () => {
    render(<PlayerCard {...base} tags={[{ text: 'added wk 2', tone: 'good' }]} />)
    expect(screen.getByText('added wk 2').className).toContain('gx-card-tag--good')
  })

  it('announces upgraded in the accessible description', () => {
    render(<PlayerCard {...base} accent="upgraded" />)
    expect(screen.getByRole('button')).toHaveAccessibleDescription(/upgraded/)
  })

  it('announces below expectation in the accessible description of a dimmed card', () => {
    render(<PlayerCard {...base} accent="dimmed" />)
    expect(screen.getByRole('button')).toHaveAccessibleDescription(/below expectation/)
  })

  it('uses the given headshot source, then the ESPN headshot, then initials', () => {
    const { container } = render(<PlayerCard {...base} espnId={12345} portraitSrc="https://cdn.nba.com/x.png" />)
    const photo = () => container.querySelector<HTMLImageElement>('.gx-cutout')!
    expect(photo()).toHaveAttribute('src', 'https://cdn.nba.com/x.png')
    fireEvent.error(photo())
    expect(photo()).toHaveAttribute('src', 'https://a.espncdn.com/i/headshots/nba/players/full/12345.png')
    fireEvent.error(photo())
    expect(screen.getByTestId('portrait-fallback')).toHaveTextContent('AM')
  })

  it('renders the hero size as art only: the same accessible name and description, no text plate', () => {
    const { container } = render(<PlayerCard {...base} size="hero" />)
    const card = screen.getByRole('button', { name: /Aday Mara/ })
    expect(card).toHaveClass('gx-card--hero')
    expect(card).toHaveAccessibleName(/Fantasy OVR 87, Amethyst/)
    expect(card).toHaveAccessibleDescription(/OKC · C · yours/)
    expect(container.querySelector('.gx-art-plate')).toBeNull()
    expect(container.querySelector('.gx-cutout')).not.toBeNull()
  })

  it('renders the wide size as art beside the rating and name, with the same accessible name', () => {
    const { container } = render(<PlayerCard {...base} size="wide" />)
    const card = screen.getByRole('button', { name: /Aday Mara, Fantasy OVR 87, Amethyst/ })
    expect(card).toHaveClass('gx-card--wide')
    expect(container.querySelector('.gx-wide-name')).toHaveTextContent('Aday Mara')
    expect(container.querySelector('.gx-wide-ovr')).toHaveTextContent('87')
    expect(container.querySelector('.gx-cutout')).not.toBeNull()
  })
})
