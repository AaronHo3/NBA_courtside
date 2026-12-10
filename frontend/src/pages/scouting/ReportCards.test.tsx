import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { NbaRatings } from '@/hooks/useApi'
import type { Report, ShortlistEntry } from '@/lib/types'
import { ReportCards } from './ReportCards'

const ratedSeasons = vi.hoisted(() => [] as Array<string | undefined>)
vi.mock('@/hooks/useApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useApi')>()
  return {
    ...actual,
    useNbaRatings: (season?: string): NbaRatings => (ratedSeasons.push(season), { get: () => undefined, meta: undefined, isLoading: false, isError: false }),
    useStatus: () => ({ data: undefined }),
  }
})

const entry = (player_id: number, rank: number, full_name: string): ShortlistEntry => ({
  player_id, rank, full_name, team_abbreviation: 'BOS', position: 'F', score: 1, eligible: true, missing: [], contributions: [], added_by: 'candidates',
  pinned: false, note: null, created_at: '', updated_at: '',
})

const report = (over: Partial<Report>): Report => ({
  report_id: 'r', title: 'T', status: 'draft', season: '2025-26', season_type: 'Regular Season', shortlist: null, sections: [], claims: [],
  data_fingerprint: null, llm_mode: 'none', model_id: null, generated_by: 'x', rendered_markdown: '', created_at: '', updated_at: '', ...over,
})

const shortlist = (entries: ShortlistEntry[]) =>
  ({ shortlist_id: 's', namespace: 'nba', label: 'L', role_id: null, role_version: null, season: '2025-26', season_type: 'Regular Season', cohort: null, ranking_meta: null, notes: null, created_at: '', updated_at: '', entries }) as Report['shortlist']

const names = () =>
  within(screen.getByRole('region', { name: 'Players in this report' }))
    .getAllByRole('button')
    .map((a) => a.getAttribute('aria-label') ?? a.textContent)

describe('ReportCards', () => {
  it("rates the report's season", () => {
    ratedSeasons.length = 0
    render(<MemoryRouter><ReportCards report={report({ season: '2022-23', shortlist: shortlist([entry(1, 1, 'Alpha')]) })} /></MemoryRouter>)
    expect(new Set(ratedSeasons)).toEqual(new Set(['2022-23']))
  })

  it('cards come from the shortlist in rank order', () => {
    render(<MemoryRouter><ReportCards report={report({ shortlist: shortlist([entry(2, 2, 'Bravo'), entry(1, 1, 'Alpha')]) })} /></MemoryRouter>)
    expect(names()).toEqual([expect.stringContaining('Alpha'), expect.stringContaining('Bravo')])
  })

  it('falls back to the statistical section without a shortlist', () => {
    render(<MemoryRouter><ReportCards report={report({ sections: [{ key: 'statistical', title: 'Statistical measurements', players: [{ player_id: 7, full_name: 'Seven', traits: [] }] }] })} /></MemoryRouter>)
    expect(names()).toEqual([expect.stringContaining('Seven')])
  })

  it('renders nothing without players', () => {
    const { container } = render(<MemoryRouter><ReportCards report={report({})} /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })
})
