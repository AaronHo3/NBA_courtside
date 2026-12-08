import { useEffect, useMemo, useState } from 'react'
import { TrendsBoard } from '../../components/game/TrendsBoard'
import type { TrendSeries } from '../../components/game/trends'
import { api } from '../api/client'
import type { TrendsResponse } from '../api/types'
import { PageHeader } from '../components/ui/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { buildUrl } from '../lib/router'
import { useDraftStore } from '../store/draftStore'

/** ESPN eligibility groups (G, F and UTIL are slots, not positions). Mirrors FANTASY_POSITIONS in services/fantasy/app/season/trends.py. */
const FANTASY_POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C']
const RATING = 'Fantasy OVR'
const NO_LOGS = 'No game logs stored yet — refresh game logs on My league.'
/** Demo leagues run on synthetic logs, so there is nothing to refresh. */
const NO_DEMO_DAYS = 'The demo league has no game days yet.'

function toSeries(res: TrendsResponse): TrendSeries[] {
  return res.series.map((s) => ({ id: s.player_id, name: s.name, team: s.team ?? null, positions: s.positions, points: s.points }))
}

/** Fantasy OVR over the season for the active league: movers, chart and table (watching only, no advice). */
export function TrendsScreen() {
  const sessionId = useDraftStore((s) => s.sessionId)
  const state = useDraftStore((s) => s.state)
  const stateStatus = useDraftStore((s) => s.stateStatus)
  // Results are kept with the session they belong to, so a league switch never shows the previous league's board.
  const [loaded, setLoaded] = useState<{ sid: string; data: TrendsResponse | null; error: string | null } | null>(null)
  const ready = Boolean(sessionId && state?.is_complete)

  useEffect(() => {
    if (!sessionId || !ready) return
    let cancelled = false
    api
      .seasonTrends(sessionId)
      .then((res) => {
        if (!cancelled) setLoaded({ sid: sessionId, data: res, error: null })
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoaded({ sid: sessionId, data: null, error: e instanceof Error ? e.message : String(e) })
      })
    return () => {
      cancelled = true
    }
  }, [sessionId, ready])

  const current = loaded && loaded.sid === sessionId ? loaded : null
  const data = current?.data ?? null
  const error = current?.error ?? null
  const series = useMemo(() => (data ? toSeries(data) : []), [data])

  if (!state && stateStatus === 'loading') return <LoadingState title="Loading session" />
  if (!sessionId || !state) {
    return (
      <EmptyState title="No session loaded" action={<a href={buildUrl('setup', null)}>Go to setup</a>}>
        Trends follow the Fantasy OVR of a drafted league.
      </EmptyState>
    )
  }
  if (!state.is_complete) return <EmptyState title="Trends open once the draft is complete" />

  const note = data ? (
    <>
      {data.is_demo ? 'Demo league: synthetic game logs. ' : ''}
      Fantasy OVR rebuilt for every game date from the stored game logs; the first point is preseason.
      {data.overrides > 0 ? ' Uses the minutes overrides set today for every date.' : ''}
    </>
  ) : null

  return (
    <div className="screen">
      <PageHeader title="Trends" description="Who is rising and falling in Fantasy OVR, overall and at each position." />
      {error ? (
        <ErrorState title="Could not load trends">{error}</ErrorState>
      ) : !data ? (
        <LoadingState title="Rebuilding the season" />
      ) : (
        <TrendsBoard series={series} dates={data.dates} positions={FANTASY_POSITIONS} ratingLabel={RATING} note={note} empty={data.reason ? (data.is_demo ? NO_DEMO_DAYS : NO_LOGS) : undefined} />
      )}
    </div>
  )
}
