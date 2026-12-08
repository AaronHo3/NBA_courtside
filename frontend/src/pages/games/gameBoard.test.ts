import { describe, expect, it } from 'vitest'
import type { Game, Team } from '@/lib/types'
import { gameBoardProps } from './gameBoard'

const teams = [
  { team_id: 1, abbreviation: 'BOS', city: 'Boston', name: 'Celtics', full_name: 'Boston Celtics', conference: 'East', division: 'Atlantic' },
  { team_id: 2, abbreviation: 'LAL', city: 'Los Angeles', name: 'Lakers', full_name: 'Los Angeles Lakers', conference: 'West', division: 'Pacific' },
] as Team[]

const game = (over: Partial<Game> = {}): Game =>
  ({ game_id: '0022500001', season: '2025-26', season_type: 'Regular Season', game_date: '2025-11-05T00:00:00', home_team_id: 1, away_team_id: 2,
    home_score: 110, away_score: 104, status: 'Final', neutral_site: false, periods: 4, attendance: null, arena: null, source_endpoint: 'x', ...over }) as Game

describe('gameBoardProps', () => {
  it('away left, home right with scores', () => {
    expect(gameBoardProps(game(), teams)).toEqual({ left: { label: 'LAL', score: 104 }, right: { label: 'BOS', score: 110 }, center: 'Nov 5', centerSub: 'Final' })
  })

  it('unplayed and neutral games', () => {
    const unplayed = gameBoardProps(game({ home_score: null, away_score: 99, status: 'Scheduled' }), teams)
    expect(unplayed.left.score).toBe('–')
    expect(unplayed.right?.score).toBe('–')
    expect(unplayed.centerSub).toBe('Scheduled')
  })

  it('a finished neutral-site game still says Final', () => {
    expect(gameBoardProps(game({ neutral_site: true }), teams).centerSub).toBe('Final · Neutral site')
  })

  it('an unscored game shows its status capitalised', () => {
    expect(gameBoardProps(game({ home_score: null, away_score: null, status: 'scheduled' }), teams).centerSub).toBe('Scheduled')
    expect(gameBoardProps(game({ home_score: null, away_score: null, status: 'scheduled', neutral_site: true }), teams).centerSub).toBe('Neutral site')
  })

  it('unknown team falls back to its id', () => {
    const b = gameBoardProps(game({ home_team_id: 77 }), teams)
    expect(b.right?.label).toBe('77')
    expect(gameBoardProps(game(), undefined).left.label).toBe('2')
  })
})
