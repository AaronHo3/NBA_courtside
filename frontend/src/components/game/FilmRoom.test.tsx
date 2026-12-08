import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FilmFrame, ReplayHud } from './FilmRoom'
import { hudModeOf } from './hudMode'

describe('FilmFrame', () => {
  it('frame is a labelled section', () => {
    render(<FilmFrame title="Film room"><p>inside</p></FilmFrame>)
    const frame = screen.getByRole('region', { name: 'Film room' })
    expect(frame).toHaveClass('gx-film')
    expect(frame).toHaveTextContent('inside')
  })
})

describe('ReplayHud', () => {
  it('hud shows mode and time code', () => {
    render(<ReplayHud time="1:02.5" total="4:10.0" mode="replay" />)
    const hud = screen.getByRole('status')
    expect(hud).toHaveTextContent('REPLAY')
    expect(hud).toHaveTextContent('1:02.5 / 4:10.0')
  })

  it('names every mode in text', () => {
    const { rerender } = render(<ReplayHud time="0:00.0" total="1:00.0" mode="live" />)
    expect(screen.getByRole('status')).toHaveTextContent('LIVE')
    rerender(<ReplayHud time="0:00.0" total="1:00.0" mode="non_game" />)
    expect(screen.getByRole('status')).toHaveTextContent('NON-GAME')
    rerender(<ReplayHud time="0:00.0" total="1:00.0" mode="unknown" />)
    expect(screen.getByRole('status')).toHaveTextContent('UNKNOWN')
  })

  it('hud without a segment', () => {
    render(<ReplayHud time="0:12.0" total="1:00.0" mode={null} />)
    const hud = screen.getByRole('status')
    expect(hud).toHaveTextContent('NO SEGMENT')
    expect(hud).toHaveTextContent('0:12.0 / 1:00.0')
  })
})

describe('hudModeOf', () => {
  it('passes known segment classes through', () => {
    expect(hudModeOf('live')).toBe('live')
    expect(hudModeOf('non_game')).toBe('non_game')
  })

  it('anything else is no segment', () => {
    expect(hudModeOf('timeout')).toBeNull()
    expect(hudModeOf('toString')).toBeNull()
    expect(hudModeOf(null)).toBeNull()
    expect(hudModeOf(undefined)).toBeNull()
  })

  it('an unknown class never renders an empty chip', () => {
    render(<ReplayHud time="0:01" total="0:10" mode={hudModeOf('timeout')} />)
    expect(screen.getByRole('status')).toHaveTextContent('NO SEGMENT')
  })
})
