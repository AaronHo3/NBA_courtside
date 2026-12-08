import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Panel } from './index'

describe('Panel', () => {
  it('fades in by default', () => {
    render(<Panel question="Q">x</Panel>)
    expect(screen.getByRole('heading', { name: 'Q' }).closest('section')).toHaveClass('rise-in')
  })

  it('still panels never animate on load', () => {
    render(<Panel question="Q" still>x</Panel>)
    expect(screen.getByRole('heading', { name: 'Q' }).closest('section')).not.toHaveClass('rise-in')
  })
})
