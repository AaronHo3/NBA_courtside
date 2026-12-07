import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { RatingsSection } from './MethodsSections'

vi.mock('@/hooks/useApi', () => ({
  useLenses: () => ({
    data: {
      data: [
        { key: 'scoring_efficiency', label: 'Scoring efficiency', description: '', caveat: null, components: [] },
        {
          key: 'balanced', label: 'Balanced profile', description: '', caveat: null,
          components: [
            { metric: 'ts_pct', weight: 1, higher_is_better: true, label: 'True shooting %', kind: 'pct' },
            { metric: 'tov', weight: 0.5, higher_is_better: false, label: 'Turnovers', kind: 'counting' },
          ],
        },
      ],
    },
  }),
  useNbaRatings: () => ({ get: () => undefined, meta: undefined, isLoading: true, isError: false }),
}))

describe('RatingsSection', () => {
  it('documents both ratings and the tier table', () => {
    render(<MemoryRouter><RatingsSection /></MemoryRouter>)
    expect(document.getElementById('ratings')).not.toBeNull()
    expect(screen.getByRole('heading', { name: 'NBA OVR' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Fantasy OVR' })).toBeInTheDocument()
    expect(screen.getAllByText(/not an official rating/).length).toBeGreaterThan(0)
    expect(screen.getByText(/True shooting %/)).toHaveTextContent(/weight 1/)
    expect(screen.getByText(/Turnovers/)).toHaveTextContent(/lower is better/)
    const table = screen.getByRole('table', { name: /tiers/i })
    expect(within(table).getByText('Pink Diamond')).toBeInTheDocument()
    expect(within(table).getByText('95–99')).toBeInTheDocument()
    expect(within(table).getByText('under 50')).toBeInTheDocument()
  })
})
