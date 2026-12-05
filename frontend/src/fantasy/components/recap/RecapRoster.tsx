import { useState } from 'react'
import type { DraftStateView } from '../../api/types'
import { placeholderPlayer } from '../../lib/cardProps'
import { leagueCategoryStats } from '../../lib/cardStats'
import { useDraftStore } from '../../store/draftStore'
import { PlayerCardGrid, type PlayerCardItem } from '../season/PlayerCardGrid'

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches
}

interface RosterEntry {
  playerId: string
  tag: PlayerCardItem['tags']
}

/**
 * A manager's final roster in pick order, then players added after the draft. With roster moves the
 * current roster decides who is on it (a dropped draftee is left out); without, it is the drafted roster.
 */
function rosterEntries(state: DraftStateView, managerId: string): RosterEntry[] {
  const drafted = state.rosters[managerId] ?? []
  const current = state.has_roster_moves ? state.current_rosters[managerId] ?? drafted : drafted
  const onRoster = new Set(current)
  const roundOf = new Map(state.schedule.map((p) => [p.overall, p.round]))
  const draftedEntries = state.picks
    .filter((p) => p.manager_id === managerId && onRoster.has(p.player_id))
    .sort((a, b) => a.overall - b.overall)
    .map((p) => ({
      playerId: p.player_id,
      tag: [{ text: `R${roundOf.get(p.overall) ?? '?'} · #${p.overall}${p.is_keeper ? ' · keeper' : ''}` }],
    }))
  const draftedSet = new Set(drafted)
  const added = current.filter((id) => !draftedSet.has(id)).map((id) => ({ playerId: id, tag: [{ text: 'added', tone: 'good' as const }] }))
  return [...draftedEntries, ...added]
}

/** My final roster as full cards, with a reveal the user can play in pick order. */
export function RecapRoster({ managerId }: { managerId: string }) {
  const state = useDraftStore((s) => s.state)
  const players = useDraftStore((s) => s.players)
  const openDrawer = useDraftStore((s) => s.openDrawer)
  const loading = useDraftStore((s) => s.playersStatus === 'loading')
  // 0 = never revealed; each press bumps it, remounting the grid so the reveal restarts.
  const [revealKey, setRevealKey] = useState(0)
  if (!state) return null
  if (loading) return <p className="muted">Loading players…</p>
  const categories = state.league.categories ?? []
  const items: PlayerCardItem[] = rosterEntries(state, managerId).map(({ playerId, tag }) => {
    const player = players[playerId] ?? placeholderPlayer(playerId)
    return { player, owner: '', stats: leagueCategoryStats(player, categories), tags: tag }
  })
  if (items.length === 0) return <p className="muted">No players yet.</p>
  const revealing = revealKey > 0 && !prefersReducedMotion()
  return (
    <div className="stack">
      <div className="row">
        <button type="button" className="small" onClick={() => setRevealKey((k) => k + 1)}>
          Reveal in pick order
        </button>
      </div>
      <PlayerCardGrid key={revealKey} items={items} onOpen={openDrawer} label="My final roster" reveal={revealing} />
    </div>
  )
}
