import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlayerCard } from '@/components/game/PlayerCard'
import { useNbaRatings } from '@/hooks/useApi'
import { NBA_RATING_LABEL, nbaCardProps, nbaRatingHelp } from './nbaRating'
import type { NbaRatingMeta, NbaRatingRow } from './types'

const meta: NbaRatingMeta = {
  season: '2025-26',
  season_type: 'Regular Season',
  lens: 'balanced',
  min_gp: 10,
  min_minutes: 100,
  population_size: 400,
  method: 'Percentile of the Balanced lens score among players with at least 10 games and 100 minutes this regular season, mapped linearly to 40–99. A user-defined index, not an official rating.',
}
const shai = { player_id: 1628983, full_name: 'Shai', team_abbreviation: 'OKC', position: 'G-F' }
const row = (over: Partial<NbaRatingRow>): NbaRatingRow => ({
  player_id: 1628983, ovr: 97, tier: 'Pink Diamond', reason: null, source: 'derived:balanced-lens', fetched_at: '2026-12-01T00:00:00Z', ...over,
})

afterEach(() => vi.restoreAllMocks())

describe('nbaCardProps', () => {
  it('builds an NBA card', () => {
    const p = nbaCardProps(shai, row({}), meta)
    expect(p.positions).toEqual(['G', 'F'])
    expect(p.ovr).toBe(97)
    expect(p.ratingLabel).toBe(NBA_RATING_LABEL)
    expect(p.ratingLabel).toBe('NBA OVR')
    expect(p.portraitSrc).toContain('1628983')
    expect(p.team).toBe('OKC')
    expect(p.espnId).toBeNull()
    expect(p.ratingHelp).toBe(`${meta.method} Season: 2025-26.`)
  })

  it('unrated card says not enough games', () => {
    const p = nbaCardProps(shai, row({ ovr: null, tier: null, reason: 'not enough games' }), meta)
    expect(p.ovr).toBeNull()
    expect(p.tags?.[0].text).toBe('not enough games')
  })

  it('a player missing from loaded ratings did not play the rated season', () => {
    const p = nbaCardProps(shai, undefined, meta)
    expect(p.ovr).toBeNull()
    expect(p.tags?.[0].text).toBe('no 2025-26 regular season')
  })

  it('no tag while ratings load', () => {
    const p = nbaCardProps(shai, undefined, undefined)
    expect(p.tags ?? []).toHaveLength(0)
    expect(p.ovr).toBeNull()
  })

  it('demo flag', () => {
    expect(nbaCardProps(shai, row({}), meta, true).demo).toBe(true)
  })

  it('help text falls back without meta', () => {
    expect(nbaRatingHelp()).toMatch(/^Percentile of the Balanced lens.*not an official rating\.$/)
  })
})

function RatedCard() {
  const ratings = useNbaRatings()
  return <PlayerCard {...nbaCardProps(shai, ratings.get(shai.player_id), ratings.meta)} />
}

describe('useNbaRatings', () => {
  it('pages render while ratings load or fail', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <RatedCard />
      </QueryClientProvider>,
    )
    expect(screen.getByRole('group', { name: 'Shai, NBA OVR, Unrated' })).toBeInTheDocument()
    await vi.waitFor(() => expect(qc.getQueryState(['nba-ratings', null])?.status).toBe('error'), { timeout: 3000 })
    expect(screen.getByRole('group', { name: 'Shai, NBA OVR, Unrated' })).toBeInTheDocument()
  })

  it('joins rows by player id once loaded', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, error: null, data: [row({})], meta }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <RatedCard />
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('group', { name: 'Shai, NBA OVR 97, Pink Diamond' })).toBeInTheDocument()
  })
})
