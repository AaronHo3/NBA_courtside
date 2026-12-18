import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NbaRatings } from '@/hooks/useApi'
import type { NbaRatingMeta, NbaRatingRow, PlayerProfile } from '@/lib/types'
import { ProfileHero } from './ProfileHero'

const meta: NbaRatingMeta = {
  season: '2025-26', season_type: 'Regular Season', lens: 'balanced', min_gp: 10, min_minutes: 100, population_size: 400,
  method: 'Percentile of the Balanced lens score among players with at least 10 games and 100 minutes this regular season, mapped linearly to 40–99. A user-defined index, not an official rating.',
}
const SGA = 1628983
const rated: NbaRatingRow = { player_id: SGA, ovr: 97, tier: 'Pink Diamond', reason: null, source: 'derived:balanced-lens', fetched_at: null }

const state: { rating: NbaRatingRow | undefined; fantasy: { ovr: number } | null; asked: Array<string | undefined> } = { rating: rated, fantasy: null, asked: [] }

vi.mock('@/hooks/useApi', () => ({
  useNbaRatings: (season?: string): NbaRatings => {
    state.asked.push(season)
    return { get: () => state.rating, meta: { ...meta, season: season ?? meta.season }, isLoading: false, isError: false }
  },
  useStatus: () => ({ data: undefined }),
}))
vi.mock('@/lib/fantasyBridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/fantasyBridge')>()
  return {
    ...actual,
    useFantasyPlayer: () => ({
      player: state.fantasy
        ? { ...state.fantasy, injury_status: null, eligible_positions: ['PG'], primary_position: 'PG', eligibility_verified: true, drafted_overall: 1, rank: 1, adp: 1, projection_source: 'blend' }
        : null,
      isLoading: false,
      hasSession: state.fantasy !== null,
      sessionId: state.fantasy ? 'demo' : null,
    }),
  }
})

const profile = {
  bio: { player_id: SGA, full_name: 'Shai Gilgeous-Alexander', position: 'G', birthdate: null, from_year: 2018, to_year: 2025, is_active: true, draft_year: 2018, draft_round: 1, draft_number: 11, country: null, school: null },
  measurements: { roster: { height_in: 78, weight_lb: 195, source: 'x', note: '' }, combine: null },
  seasons: [],
  career: { seasons: 7 },
  timeline: [],
} as unknown as PlayerProfile

function renderHero(focusSeason = '2025-26') {
  return render(
    <MemoryRouter>
      <ProfileHero
        profile={profile}
        focusSeason={focusSeason}
        focusTimeline={{ season: focusSeason, stints: [{ season: focusSeason, season_type: 'Regular Season', team_id: 1, team_abbreviation: 'OKC', team_name: 'Thunder', gp: 60, min: 2000 }], traded: false, gp: 60, min: 2000 }}
        playedSeasons={['2023-24', '2025-26']}
        onFocusChange={() => {}}
        cardStats={[{ label: 'PTS', value: '31.4' }]}
      />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  state.rating = rated
  state.fantasy = null
})

describe('ProfileHero', () => {
  it('leads with the NBA card', () => {
    renderHero()
    expect(screen.getByRole('group', { name: /Shai Gilgeous-Alexander, NBA OVR 97, Pink Diamond/ })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /NBA OVR 97/ })).toHaveAccessibleDescription(/PTS 31.4/)
  })

  it('toggles to the fantasy rating', async () => {
    state.fantasy = { ovr: 88 }
    renderHero()
    await userEvent.click(screen.getByRole('radio', { name: 'Fantasy OVR' }))
    expect(screen.getByRole('group', { name: /Shai Gilgeous-Alexander, Fantasy OVR 88, Amethyst/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'NBA OVR' }))
    expect(screen.getByRole('group', { name: /NBA OVR 97/ })).toBeInTheDocument()
  })

  it('no toggle without a fantasy player', () => {
    renderHero()
    expect(screen.queryByRole('radiogroup', { name: 'Rating' })).toBeNull()
  })

  it('profile of a retired player', () => {
    state.rating = undefined
    renderHero()
    const card = screen.getByRole('group', { name: /NBA OVR, Unrated/ })
    expect(card).toHaveAccessibleDescription(/no 2025-26 regular season/)
  })

  it('the card rates the profile season, not the current one', () => {
    renderHero('2023-24')
    expect(state.asked.at(-1)).toBe('2023-24')
    expect(screen.getByRole('group', { name: /NBA OVR/ })).toHaveAccessibleDescription(/Season: 2023-24/)
  })
})
