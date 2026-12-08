import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SystemMenu, SystemRows } from './SystemMenu'

const items = [
  { id: 'status', title: 'Status' },
  { id: 'snapshots', title: 'Snapshots' },
]

describe('SystemMenu', () => {
  it('marks the active item with aria-current and a marker', () => {
    render(<SystemMenu label="On this page" items={items} activeId="snapshots"><p>body</p></SystemMenu>)
    const nav = screen.getByRole('navigation', { name: 'On this page' })
    const current = within(nav).getByRole('link', { current: 'location' })
    expect(current).toHaveTextContent('Snapshots')
    expect(current).toHaveTextContent('▸')
    expect(within(nav).getByRole('link', { name: /Status/ })).not.toHaveAttribute('aria-current')
    expect(screen.getByText('body')).toBeInTheDocument()
  })

  it('items link to their section ids', () => {
    render(<SystemMenu label="On this page" items={items} activeId={null}><p /></SystemMenu>)
    const links = within(screen.getByRole('navigation')).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#status', '#snapshots'])
    expect(links[0]).toHaveTextContent('01.')
  })
})

describe('SystemRows', () => {
  it('rows render label, value and detail', () => {
    render(<SystemRows rows={[{ key: 'sessions', label: 'Sessions', value: 3, detail: 'stored locally' }]} />)
    expect(screen.getByText('Sessions')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('stored locally')).toBeInTheDocument()
  })

  it('tone is never colour alone', () => {
    render(<SystemRows rows={[{ key: 'a', label: 'Backend', value: 'running', tone: 'good' }, { key: 'b', label: 'Worker', value: 'down', tone: 'bad' }]} />)
    expect(screen.getByText('(ok)')).toBeInTheDocument()
    expect(screen.getByText('(error)')).toBeInTheDocument()
  })
  it('tone suffix is not repeated when the value already says it', () => {
    render(<SystemRows rows={[{ key: 'a', label: 'Backend', value: 'ok', tone: 'good' }]} />)
    expect(screen.queryByText('(ok)')).toBeNull()
    expect(screen.getByText('ok')).toBeInTheDocument()
  })
})
