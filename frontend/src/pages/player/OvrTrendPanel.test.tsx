import { render, screen } from '@testing-library/react'
import type { NbaTrendMeta, NbaTrendRow } from '@/lib/types'
import { OvrTrendPanel } from './OvrTrendPanel'

const D = ['2025-11-01', '2025-11-20', '2025-12-06']
const row = (id: number, pos: string[], ovrs: number[]): NbaTrendRow => ({
  player_id: id, name: `P${id}`, team: 'BOS', positions: pos, points: ovrs.map((ovr, i) => ({ date: D[i], ovr })), source: 'demo', fetched_at: null,
})
const meta = { season: '2025-26', seasons: ['2025-26'], season_type: 'Regular Season', dates: D, latest_date: D[2], label: 'Trend OVR — uses plus/minus in place of net rating', min_gp: 10, min_minutes: 100, reason: null } as NbaTrendMeta
let rows: NbaTrendRow[] = []
vi.mock('@/hooks/useApi', () => ({ useNbaTrends: () => ({ data: { data: rows, meta }, isLoading: false, error: null }) }))

describe('OvrTrendPanel', () => {
  it('shows the player trend with his position rank', () => {
    rows = [row(1, ['F'], [60, 70, 80]), row(2, ['F'], [90, 90, 90]), row(3, ['G'], [70, 70, 70])]
    const { container } = render(<OvrTrendPanel playerId={1} season="2025-26" />)
    expect(screen.getByRole('img', { name: /P1 \(80\)/ })).toBeInTheDocument()
    expect(screen.getByText(/2nd of 2 F/)).toBeInTheDocument()
    expect(container.querySelectorAll('path.gx-trend-context')).toHaveLength(1)
  })

  it('draws nothing while another season\'s data is still on hand', () => {
    rows = [row(1, ['F'], [60, 70, 80])]
    const { container } = render(<OvrTrendPanel playerId={1} season="2024-25" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('is hidden when the player has no points', () => {
    rows = [row(2, ['F'], [90, 90, 90])]
    const { container } = render(<OvrTrendPanel playerId={1} season="2025-26" />)
    expect(container).toBeEmptyDOMElement()
  })
})
