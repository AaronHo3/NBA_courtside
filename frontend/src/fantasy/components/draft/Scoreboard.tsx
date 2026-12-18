import { useState } from 'react'
import type { DraftStateView } from '../../api/types'
import { lastCommittedPick, managerName } from '../../lib/draftState'
import { useDraftStore } from '../../store/draftStore'
import { Icon } from '../ui/Icon'

const ORDER_BEFORE = 4
const ORDER_SPAN = 10

/** Short label for a pick-order slot: "You", or the manager's name. */
function slotOwner(state: DraftStateView, managerId: string): string {
  return managerId === state.league.user_manager_id ? 'You' : managerName(state, managerId)
}

/**
 * The broadcast pick order: ten slots around the pick on the clock, the active one emphasised, made picks
 * showing who went. The arrows page the window; it re-centres when the board moves.
 */
function PickOrder({ state }: { state: DraftStateView }) {
  const players = useDraftStore((s) => s.players)
  const current = state.current_pick?.overall ?? state.schedule.length + 1
  const [shift, setShift] = useState({ at: current, by: 0 })
  const by = shift.at === current ? shift.by : 0

  const byOverall = new Map(state.picks.map((p) => [p.overall, p]))
  const total = state.schedule.length
  const start = Math.max(0, Math.min(total - ORDER_SPAN, current - 1 - ORDER_BEFORE + by))
  const slots = state.schedule.slice(start, start + ORDER_SPAN)
  if (slots.length === 0) return null
  const page = (d: number) => setShift({ at: current, by: by + d })
  return (
    <nav className="pick-order" aria-label="Pick order">
      <span className="pick-order-k" aria-hidden="true">Pick<br />order</span>
      <button type="button" className="pick-order-nav" aria-label="Earlier picks" disabled={start === 0} onClick={() => page(-5)}>‹</button>
      <ol className="pick-order-list">
        {slots.map((slot) => {
          const pick = byOverall.get(slot.overall)
          const active = slot.overall === current
          const mine = slot.manager_id === state.league.user_manager_id
          const who = pick ? players[pick.player_id]?.name ?? pick.player_id : null
          return (
            <li key={slot.overall} className={['pick-slot', active && 'is-active', mine && 'is-mine', pick && 'is-made'].filter(Boolean).join(' ')} aria-current={active ? 'step' : undefined}>
              <span className="pick-slot-n tnum">{slot.overall}</span>
              <span className="pick-slot-who">{slotOwner(state, slot.manager_id)}</span>
              {who && <span className="pick-slot-player">{who}</span>}
            </li>
          )
        })}
      </ol>
      <button type="button" className="pick-order-nav" aria-label="Later picks" disabled={start + ORDER_SPAN >= total} onClick={() => page(5)}>›</button>
    </nav>
  )
}

/** Status strip for time pressure: who is on the clock, round · pick, my next pick, undo. Technical state lives in TechStatus. */
export function Scoreboard() {
  const state = useDraftStore((s) => s.state)
  const pending = useDraftStore((s) => s.pendingCommit)
  const players = useDraftStore((s) => s.players)
  const updateLeague = useDraftStore((s) => s.updateLeague)
  const undoLastPick = useDraftStore((s) => s.undoLastPick)
  if (!state) return null
  const cp = state.current_pick
  const total = state.schedule.length
  const uid = state.league.user_manager_id
  const onClockIsMe = state.on_clock_manager_id === uid
  const last = lastCommittedPick(state)

  const chooseTeam = (id: string) => {
    if (id === uid) return
    const name = managerName(state, id)
    if (!window.confirm(`Set "${name}" as your team? The pick schedule and every recommendation will recompute for that slot.`)) return
    void updateLeague({ ...state.league, user_manager_id: id, managers: state.league.managers.map((m) => ({ ...m, is_user: m.id === id })) })
  }
  const undo = async () => {
    if (!last) return
    const pname = players[last.player_id]?.name ?? last.player_id
    if (!window.confirm(`Undo pick #${last.overall}: ${pname} → ${managerName(state, last.manager_id)}?`)) return
    await undoLastPick()
  }
  const picksAway = state.picks_until_user_turn

  return (
    <header className="draft-room-head">
    <div className="draft-room-title">
      <h1 className="draft-room-h">Draft room</h1>
      <p className="draft-room-pick" aria-hidden="true">{cp ? `Round ${cp.round} / Pick ${cp.overall}` : 'Draft complete'}</p>
    </div>
    <div className="status-strip" role="region" aria-label="Draft status">
      <div className={onClockIsMe ? 'cell clock me' : 'cell clock'}>
        <span className="k">
          <span className={state.is_complete ? 'live done' : 'live'} data-testid="top-mode">
            {state.is_complete ? 'Draft complete' : 'Live'}
          </span>
          {!state.is_complete && ' · On the clock'}
        </span>
        <span className="v" data-testid="top-on-clock">
          {managerName(state, state.on_clock_manager_id)}
          {onClockIsMe ? ' (you)' : ''}
        </span>
      </div>
      <div className="cell">
        <span className="k">Round · pick</span>
        <span className="v tabular">
          <span className="gx-digits gx-glow" data-testid="top-round">{cp ? cp.round : '—'}</span>
          <span className="dim"> · </span>
          <span className="gx-digits gx-glow" data-testid="top-overall">{cp ? `${cp.overall} / ${total}` : `complete (${total})`}</span>
        </span>
      </div>
      <div className="cell">
        <span className="k">My next pick</span>
        <span className="v tabular">
          <span className="gx-digits gx-glow" data-testid="top-my-next">{state.user_next_pick ? `#${state.user_next_pick.overall} (R${state.user_next_pick.round})` : '—'}</span>
          <span className="away">
            <span data-testid="top-picks-until">{picksAway ?? '—'}</span> {picksAway === 1 ? 'pick away' : 'picks away'}
          </span>
        </span>
      </div>
      <div className="cell grow">
        {last && (
          <button type="button" className="small" data-testid="board-undo" disabled={pending !== null} onClick={() => void undo()} title={`Undo the most recent pick: #${last.overall} ${players[last.player_id]?.name ?? ''}`}>
            <Icon name="undo" size={13} /> <span className="undo-label">Undo #{last.overall} {players[last.player_id]?.name ?? ''}</span>
          </button>
        )}
        <label className="me-pick">
          <span className="k">I am</span>
          <select data-testid="top-my-team" aria-label="Which team is mine" value={uid} onChange={(e) => chooseTeam(e.target.value)}>
            {state.league.managers.map((m, i) => (
              <option key={m.id} value={m.id}>
                #{i + 1} {m.name}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
    <PickOrder state={state} />
    </header>
  )
}
