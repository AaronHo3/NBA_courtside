import { useEffect } from 'react'
import { SEASON_TABS, seasonTabFrom, type SeasonTabId } from '../lib/seasonTabs'
import { PlayerDrawer } from '../components/draft/PlayerDrawer'
import { CompareTab } from '../components/season/CompareTab'
import { FreeAgentsTab } from '../components/season/FreeAgentsTab'
import { LeaguePlayersTab } from '../components/season/LeaguePlayersTab'
import { LinkDialog } from '../components/season/LinkDialog'
import { MatchupsTab } from '../components/season/MatchupsTab'
import { PowerTab } from '../components/season/PowerTab'
import { PredictionsTab } from '../components/season/PredictionsTab'
import { PuntTab } from '../components/season/PuntTab'
import { ResultsTab } from '../components/season/ResultsTab'
import { ScheduleTab } from '../components/season/ScheduleTab'
import { SyncBar } from '../components/season/SyncBar'
import { TodayTab } from '../components/season/TodayTab'
import { HowItWorks } from '../components/ui/HowItWorks'
import { PageHeader } from '../components/ui/PageHeader'
import { Segmented } from '../components/ui/Segmented'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { setHashQuery, useHashQuery } from '../lib/hashQuery'
import { buildUrl } from '../lib/router'
import { useDraftStore } from '../store/draftStore'
import { useSeasonStore } from '../store/seasonStore'

type Tab = SeasonTabId

/** In-season view: ESPN-synced rosters, this week's matchups, today's brief, power rankings, free agents, comparisons, schedule, punts, results. */
export function SeasonScreen() {
  const sessionId = useDraftStore((s) => s.sessionId)
  const state = useDraftStore((s) => s.state)
  const stateStatus = useDraftStore((s) => s.stateStatus)
  const overview = useSeasonStore((s) => s.overview)
  const overviewStatus = useSeasonStore((s) => s.overviewStatus)
  const overviewError = useSeasonStore((s) => s.overviewError)
  const loadOverview = useSeasonStore((s) => s.loadOverview)
  const start = useSeasonStore((s) => s.start)
  const stop = useSeasonStore((s) => s.stop)
  // The tab lives in the URL only: the shell's breadcrumb, sidebar and title read the same hash.
  const tab: Tab = seasonTabFrom(useHashQuery().tab)

  useEffect(() => {
    if (sessionId) {
      void loadOverview(sessionId)
      start() // re-arm a remembered auto-refresh setting while the screen is open
    }
    return () => stop()
  }, [sessionId, loadOverview, start, stop])

  // While the session loads, say so; "No session loaded" is for when there is none.
  if (!state && stateStatus === 'loading') return <LoadingState title="Loading session" />
  if (!sessionId || !state) {
    return (
      <EmptyState title="No session loaded" action={<a href={buildUrl('setup', null)}>Go to setup</a>}>
        The season view follows a drafted session that is linked to an ESPN league.
      </EmptyState>
    )
  }
  if (!state.is_complete) {
    return (
      <EmptyState title="The season view opens once the draft is complete" action={<a href={buildUrl('draft', sessionId)}>Back to the draft</a>}>
        Record every pick first; rosters, matchups and free agents then follow ESPN.
      </EmptyState>
    )
  }
  const linked = state.league.espn_league_id !== null && state.league.espn_league_id !== undefined
  const userId = state.league.user_manager_id
  // League, week, sync time and the demo flag are in the shell's fantasy context bar.
  const pick = (t: Tab) => setHashQuery({ tab: t }, { push: true })

  return (
    <div className="stack season-screen" data-testid="season">
      <PageHeader
        title={SEASON_TABS.find((t) => t.id === tab)?.label ?? 'Season'}
        description="This week's matchup odds, power rankings, every team's players, free-agent swaps and ESPN results for your league. Odds come from simulated weeks on real NBA schedules; results come from ESPN."
      />
      {linked ? <SyncBar sessionId={sessionId} /> : <LinkDialog sessionId={sessionId} />}
      {overviewStatus === 'error' && <ErrorState title="Could not load the season overview">{overviewError}</ErrorState>}
      <section className="panel">
        <Segmented<Tab> label="Season views" value={tab} onChange={pick} options={SEASON_TABS.map((t) => ({ id: t.id, label: t.label, testId: `season-tab-${t.id}` }))} />
        {!overview && overviewStatus === 'loading' && <LoadingState title="Simulating this week's matchups" />}
        {overview && tab === 'matchups' && (linked ? <MatchupsTab sessionId={sessionId} userId={userId} /> : <EmptyState title="Link the league to see ESPN pairings" />)}
        {overview && tab === 'today' && <TodayTab sessionId={sessionId} userId={userId} />}
        {overview && tab === 'power' && <PowerTab />}
        {overview && tab === 'players' && (linked ? <LeaguePlayersTab sessionId={sessionId} /> : <EmptyState title="Link the league to see every team's players" />)}
        {overview && tab === 'free-agents' && <FreeAgentsTab sessionId={sessionId} />}
        {overview && tab === 'compare' && <CompareTab sessionId={sessionId} />}
        {overview && tab === 'schedule' && <ScheduleTab sessionId={sessionId} />}
        {overview && tab === 'punt' && <PuntTab sessionId={sessionId} />}
        {overview && tab === 'results' && (linked ? <ResultsTab sessionId={sessionId} userId={userId} /> : <EmptyState title="Link the league to see ESPN results" />)}
        {overview && tab === 'predictions' && (linked ? <PredictionsTab sessionId={sessionId} userId={userId} /> : <EmptyState title="Link the league to start the track record" />)}
      </section>
      <HowItWorks />
      <PlayerDrawer />
    </div>
  )
}
