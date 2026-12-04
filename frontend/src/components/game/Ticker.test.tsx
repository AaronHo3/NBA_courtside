import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Ticker, type TickerItem } from './Ticker'

const items: TickerItem[] = [
  { id: 'a', kind: 'BACK', text: 'Aday Mara · 12 days out', onSelect: () => {} },
  { id: 'b', kind: 'OUT', text: 'Kawhi Leonard' },
]

describe('Ticker', () => {
  it('empty renders nothing', () => {
    const { container } = render(<Ticker items={[]} label="Alerts" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('items are reachable once', () => {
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
})
