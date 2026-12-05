import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Ticker, type TickerItem } from './Ticker'

const items: TickerItem[] = [
  { id: 'a', kind: 'BACK', text: 'Aday Mara · 12 days out', onSelect: () => {} },
  { id: 'b', kind: 'OUT', text: 'Kawhi Leonard' },
]

/** jsdom has no layout: fake widths on the strip (clientWidth) and the hidden probe (offsetWidth). */
function mockLayout(stripWidth: number, listWidth: number): void {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private cb: () => void) {}
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(stripWidth)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(listWidth)
}

/** Lists excluding the hidden measuring probe. */
function visible(container: HTMLElement): HTMLUListElement[] {
  return [...container.querySelectorAll<HTMLUListElement>('ul:not(.gx-ticker-probe)')]
}

describe('Ticker', () => {
  beforeEach(() => vi.unstubAllGlobals())
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('empty renders nothing', () => {
    const { container } = render(<Ticker items={[]} label="Alerts" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('items are reachable once', () => {
    mockLayout(200, 600)
    render(<Ticker items={items} label="Alerts" />)
    expect(screen.getByRole('region', { name: 'Alerts' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Aday Mara/ })).toHaveLength(1)
  })

  it('kind label shown', () => {
    render(<Ticker items={items} label="Alerts" />)
    expect(screen.getAllByText('BACK')[0]).toBeInTheDocument()
  })

  it('select fires', async () => {
    const onSelect = vi.fn()
    render(<Ticker items={[{ ...items[0], onSelect }]} label="Alerts" />)
    await userEvent.click(screen.getByRole('button', { name: /Aday Mara/ }))
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('a short list renders one copy and does not scroll', () => {
    mockLayout(800, 200)
    const { container } = render(<Ticker items={items} label="Alerts" />)
    expect(visible(container)).toHaveLength(1)
    expect(container.querySelector('.gx-ticker--live')).toBeNull()
  })

  it('without ResizeObserver the ticker stays static', () => {
    const { container } = render(<Ticker items={items} label="Alerts" />)
    expect(visible(container)).toHaveLength(1)
    expect(container.querySelector('.gx-ticker--live')).toBeNull()
  })

  it('an overflowing list renders an aria-hidden, inert copy and scrolls', () => {
    mockLayout(200, 600)
    const { container } = render(<Ticker items={items} label="Alerts" />)
    const lists = visible(container)
    expect(lists).toHaveLength(2)
    expect(lists[0]).not.toHaveAttribute('aria-hidden')
    expect(lists[1]).toHaveAttribute('aria-hidden', 'true')
    expect(lists[1]).toHaveAttribute('inert')
    expect(container.querySelector('.gx-ticker--live')).not.toBeNull()
  })

  it('focus switches to the static layout and back on blur', () => {
    mockLayout(200, 600)
    const { container } = render(<Ticker items={items} label="Alerts" />)
    const button = screen.getByRole('button', { name: /Aday Mara/ })
    const strip = screen.getByRole('region', { name: 'Alerts' })
    strip.scrollLeft = 40
    act(() => button.focus())
    expect(visible(container)).toHaveLength(1)
    expect(container.querySelector('.gx-ticker--live')).toBeNull()
    expect(strip.scrollLeft).toBe(0)
    fireEvent.blur(button, { relatedTarget: document.body })
    expect(container.querySelector('.gx-ticker--live')).not.toBeNull()
  })

  it('a scrolling ticker has a pause button that works without hover or focus (touch)', () => {
    mockLayout(200, 600)
    const { container } = render(<Ticker items={items} label="Alerts" />)
    const pause = screen.getByRole('button', { name: 'Pause ticker' })
    expect(pause).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(pause)
    expect(pause).toHaveAttribute('aria-pressed', 'true')
    expect(container.querySelector('.gx-ticker--paused')).not.toBeNull()
    fireEvent.click(pause)
    expect(container.querySelector('.gx-ticker--paused')).toBeNull()
  })

  it('focusing the pause button (mouse click in Chrome, or Tab) keeps the strip scrolling so it can pause and resume', async () => {
    mockLayout(200, 600)
    const { container } = render(<Ticker items={items} label="Alerts" />)
    const pause = screen.getByRole('button', { name: 'Pause ticker' })
    await userEvent.click(pause)
    expect(pause).toHaveFocus()
    expect(container.querySelector('.gx-ticker--live')).not.toBeNull()
    expect(container.querySelector('.gx-ticker--paused')).not.toBeNull()
    await userEvent.click(pause)
    expect(container.querySelector('.gx-ticker--live')).not.toBeNull()
    expect(container.querySelector('.gx-ticker--paused')).toBeNull()
  })

  it('a ticker that fits has no pause button', () => {
    mockLayout(800, 200)
    render(<Ticker items={items} label="Alerts" />)
    expect(screen.queryByRole('button', { name: 'Pause ticker' })).toBeNull()
  })
})
