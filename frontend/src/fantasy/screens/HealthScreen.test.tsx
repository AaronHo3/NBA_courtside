import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HealthView } from '../api/types'
import { HealthScreen } from './HealthScreen'

let health: HealthView
vi.mock('../api/client', async (orig) => {
  const real = await orig<typeof import('../api/client')>()
  return { ...real, api: new Proxy({}, { get: (_t, name) => async () => (name === 'health' ? health : null) }) }
})

const snap = (over: Record<string, unknown> = {}) =>
  ({ snapshot_id: 'demo1', label: 'Demo', is_demo: true, source: 'demo', created_at: '2026-10-01T00:00:00Z', n_players: 300, adp_asof: null, ...over }) as unknown as HealthView['snapshots'][number]

beforeEach(() => {
  health = { status: 'ok', data_dir: 'data', snapshots: [snap()], default_snapshot_id: 'demo1', snapshot_errors: {}, sessions: 2, data_health: {} } as HealthView
})

describe('HealthScreen', () => {
  it('health renders the three sections in a system menu', async () => {
    render(<HealthScreen />)
    const nav = await screen.findByRole('navigation', { name: 'On this page' })
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['#status', '#snapshots', '#data-health'])
    expect(screen.getByText('Backend')).toBeInTheDocument()
    expect(screen.getByText('(ok)')).toBeInTheDocument()
    expect(screen.getByText('Sessions')).toBeInTheDocument()
  })

  it('health keeps the demo and error callouts', async () => {
    health = { ...health, snapshot_errors: { broken: 'parse failed' } }
    render(<HealthScreen />)
    expect(await screen.findByText('Running on demo data.')).toBeInTheDocument()
    expect(screen.getByText('parse failed', { exact: false })).toBeInTheDocument()
  })
})
