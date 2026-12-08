import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TierBadge } from './TierBadge'

describe('TierBadge', () => {
  it('shows rating and tier as text', () => {
    const { container } = render(<TierBadge ovr={92} />)
    const badge = container.querySelector('.gx-tier')!
    expect(badge).toHaveTextContent('92 Diamond')
    expect(badge).toHaveClass('gx-tier--diamond')
  })

  it('unrated shows a dash and why', () => {
    const { container } = render(<TierBadge ovr={null} reason="not enough games" />)
    const badge = container.querySelector('.gx-tier')!
    expect(badge).toHaveClass('gx-tier--unrated')
    expect(badge).toHaveAttribute('title', 'not enough games')
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText('unrated: not enough games')).toHaveClass('gx-sr')
  })
})
