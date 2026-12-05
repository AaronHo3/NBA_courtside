import { useViewMode, ViewToggle } from '../../components/game/ViewToggle'
import { api } from '../api/client'
import type { DraftStateView } from '../api/types'
import { ProfileTable } from '../components/draft/CategoryProfileTable'
import { OpponentRosters } from '../components/draft/OpponentRosters'
import { PlayerDrawer } from '../components/draft/PlayerDrawer'
import { TeamHand } from '../components/draft/TeamHand'
import { addedLine } from '../lib/addedLine'
import { RecapRoster } from '../components/recap/RecapRoster'
import { Icon } from '../components/ui/Icon'
import { PageHeader, type ContextChip } from '../components/ui/PageHeader'
import { StatCard, StatRow } from '../components/ui/StatCard'
import { EmptyState, LoadingState } from '../components/ui/States'
import { buildUrl } from '../lib/router'
import { selectRecCurrent, useDraftStore } from '../store/draftStore'

/** Every manager's final roster as a hand of mini cards, with who was added after the draft. */
function TeamHands({ state }: { state: DraftStateView }) {
  const players = useDraftStore((s) => s.players)
  const openDrawer = useDraftStore((s) => s.openDrawer)
  const uid = state.league.user_manager_id
  return (
    <div className="stack recap-hands">
      {state.league.managers.map((m) => {
        const drafted = state.rosters[m.id] ?? []
        const ids = state.has_roster_moves ? state.current_rosters[m.id] ?? drafted : drafted
        const added = addedLine(ids, drafted, (id) => players[id]?.name ?? id, () => null)
        return (
          <div key={m.id} className="recap-hand">
            <h3>
              {m.name}
              {m.id === uid ? ' (you)' : ''} · {ids.length} players
            </h3>
            <TeamHand ids={ids} label={`${m.name} roster`} onOpen={openDrawer} />
            {added && <p className="muted small-text">{added}</p>}
          </div>
        )
      })}
    </div>
  )
}

/** Draft recap: picks recorded, my roster as cards, my category profile, and every final roster. */
export function RecapScreen() {
  const sessionId = useDraftStore((s) => s.sessionId)
  const state = useDraftStore((s) => s.state)
  const rec = useDraftStore((s) => s.rec)
  const current = useDraftStore(selectRecCurrent)
  const notify = useDraftStore((s) => s.notify)
  const stateStatus = useDraftStore((s) => s.stateStatus)
  const [rosterView, setRosterView] = useViewMode('recap-rosters', 'cards')
  if (!state && stateStatus === 'loading') return <LoadingState title="Loading session" />
  if (!sessionId || !state) {
    return (
      <EmptyState title="No session loaded" action={<a href={buildUrl('setup', null)}>Go to setup</a>}>
        The recap summarises a draft session.
      </EmptyState>
    )
  }

  const exportJson = async () => {
    try {
      const data = await api.exportSession(sessionId)
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `draft-session-${sessionId}.json`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      notify('error', `Export failed: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  const uid = state.league.user_manager_id
  const myCount = (state.has_roster_moves ? state.current_rosters[uid] : state.rosters[uid])?.length ?? 0
  const strengths = current && rec ? Object.entries(rec.category_profile.z).filter(([, z]) => z > 1).length : null
  const weaknesses = current && rec ? Object.entries(rec.category_profile.z).filter(([, z]) => z < -1).length : null
  const chips: ContextChip[] = [{ label: 'Format', value: state.league.scoring_format.replace('h2h_', 'H2H ').replace('_', ' '), tone: state.format_confirmed ? 'neutral' : 'warn' }]

  return (
    <div className="stack" data-testid="recap">
      <PageHeader
        title={state.is_complete ? 'Draft recap' : 'Draft recap (in progress)'}
        description={state.is_complete ? 'Every pick is recorded. Your projected category profile and every final roster, before any in-season moves.' : 'A snapshot of the draft so far.'}
        chips={chips}
        actions={
          <>
            <button type="button" className="primary" onClick={() => void exportJson()}>
              <Icon name="download" size={14} /> Export session JSON
            </button>
            {!state.is_complete && <a href={buildUrl('draft', sessionId)}>Back to the draft</a>}
          </>
        }
      />
      <StatRow>
        <StatCard label="Picks recorded" value={`${state.picks.length} / ${state.schedule.length}`} detail={state.is_complete ? 'draft complete' : `${state.schedule.length - state.picks.length} to go`} />
        <StatCard label="My roster" value={myCount} detail={state.has_roster_moves ? 'after ESPN moves' : 'drafted players'} />
        <StatCard label="Strong categories" value={strengths ?? '—'} detail="z above +1" tone={strengths ? 'good' : 'neutral'} />
        <StatCard label="Weak categories" value={weaknesses ?? '—'} detail="z below −1" tone={weaknesses ? 'bad' : 'neutral'} />
      </StatRow>
      <section className="panel">
        <div className="section-title">
          <h2>My final roster</h2>
          <span className="muted">{state.has_roster_moves ? 'in pick order, then players added after the draft' : 'in pick order'}</span>
        </div>
        <RecapRoster managerId={uid} />
      </section>
      <section className="panel stat-sheet">
        <div className="section-title">
          <h2>My category profile</h2>
          <span className="muted">projected season totals</span>
        </div>
        {current && rec ? <ProfileTable profile={rec.category_profile} categories={state.league.categories ?? []} /> : <p className="muted">updating…</p>}
      </section>
      <section className="panel">
        <div className="section-title">
          <h2>Final rosters</h2>
          <span className="muted">{state.has_roster_moves ? 'current rosters; players added after the draft are marked' : 'as drafted'}</span>
          <span className="spacer" />
          <ViewToggle mode={rosterView} onChange={setRosterView} />
        </div>
        {rosterView === 'cards' ? <TeamHands state={state} /> : <OpponentRosters />}
      </section>
      <PlayerDrawer />
    </div>
  )
}
