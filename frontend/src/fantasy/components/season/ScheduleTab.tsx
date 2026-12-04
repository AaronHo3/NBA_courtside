import { useState } from 'react'
import { api as defaultApi, type ApiClient } from '../../api/client'
import type { ScheduleResponse, SchedulePlayerView } from '../../api/types'
import { fmtSigned } from '../../lib/format'
import { useInsight } from '../../lib/useInsight'
import { useSeasonStore } from '../../store/seasonStore'
import { Segmented } from '../ui/Segmented'
import { ErrorState, LoadingState } from '../ui/States'

type Span = 'playoffs' | 'this' | 'next' | 'next3'
const SPANS: Array<{ id: Span; label: string }> = [
  { id: 'playoffs', label: 'Fantasy playoffs' },
  { id: 'this', label: 'This week' },
  { id: 'next', label: 'Next week' },
  { id: 'next3', label: 'Next 3 weeks' },
]
const MAX_PERIOD = 22

function range(span: Span, current: number): { start: number | null; end: number | null } {
  if (span === 'playoffs') return { start: null, end: null }
  if (span === 'this') return { start: current, end: current }
  const start = Math.min(current + 1, MAX_PERIOD)
  return { start, end: span === 'next' ? start : Math.min(start + 2, MAX_PERIOD) }
}

interface ScheduleTabProps {
  sessionId: string
  client?: ApiClient
}

/** Games per team in a span of weeks: who plays the most in your fantasy playoffs, and which free agents ride that volume. */
export function ScheduleTab({ sessionId, client = defaultApi }: ScheduleTabProps) {
  const current = useSeasonStore((s) => s.overview?.current_period ?? 1)
  const [span, setSpan] = useState<Span>('playoffs')
  const { start, end } = range(span, current)
  const sched = useInsight(() => client.seasonSchedule(sessionId, { start, end }), `sched:${sessionId}:${start}:${end}`)
  return (
    <div className="stack schedule-tab" data-testid="schedule-tab">
      <Segmented<Span> label="Weeks" value={span} onChange={setSpan} options={SPANS.map((s) => ({ id: s.id, label: s.label, testId: `schedule-span-${s.id}` }))} />
      {sched.status === 'error' && <ErrorState title="Could not load the schedule">{sched.error}</ErrorState>}
      {!sched.data && sched.status !== 'error' && <LoadingState title="Counting games" />}
      {sched.data && <Schedule s={sched.data} />}
    </div>
  )
}

const gamesLabel = (g: number) => `${g} ${g === 1 ? 'game' : 'games'}`

/** Games as lit pips up to the period's maximum across the rows shown; the count stays in the accessible name. */
function Pips({ games, max }: { games: number; max: number }) {
  const lit = Math.max(0, games)
  const text = '●'.repeat(lit) + '○'.repeat(Math.max(0, max - lit))
  return (
    <span className="pips" role="img" aria-label={gamesLabel(games)}>
      <span aria-hidden="true">{text}</span>
    </span>
  )
}

/** The most games anyone shown has in each period, so every table's pips line up. */
const periodMaxes = (s: ScheduleResponse): number[] =>
  s.periods.map((_, i) => [...s.teams, ...s.mine, ...s.free_agents].reduce((m, r) => Math.max(m, r.games[i] ?? 0), 0))

function weekHeaders(s: ScheduleResponse) {
  return s.periods.map((p) => (
    <th key={p.period} scope="col" className="num" title={`${p.start} to ${p.end}`}>
      Wk {p.period}
    </th>
  ))
}

function PlayerTable({ label, rows, s, maxes }: { label: string; rows: SchedulePlayerView[]; s: ScheduleResponse; maxes: number[] }) {
  return (
    <div className="table-wrap">
      <table className="grid" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{label}</th>
            <th scope="col">Team</th>
            {weekHeaders(s)}
            <th scope="col" className="num">Games</th>
            <th scope="col" className="num" title="Per-game value on this season's minutes and rates">Value / game</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.player.player_id}>
              <th scope="row">{r.player.name}</th>
              <td>{r.player.team ?? 'FA'}</td>
              {r.games.map((g, i) => (
                <td key={s.periods[i]?.period ?? i} className={`num ${g >= 4 ? 'pos' : g <= 2 ? 'neg' : ''}`}>
                  <Pips games={g} max={maxes[i] ?? 0} />
                </td>
              ))}
              <td className="num">
                <b>{r.total}</b>
              </td>
              <td className="num">{fmtSigned(r.value, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Schedule({ s }: { s: ScheduleResponse }) {
  const most = s.teams.slice(0, 8)
  const fewest = s.teams.slice(-5).reverse()
  const maxes = periodMaxes(s)
  return (
    <>
      <h3 className="section-title">{s.label}</h3>
      {s.notes.map((n) => (
        <p key={n} className="muted">
          {n}
        </p>
      ))}
      <div className="schedule-teams">
        {[
          ['Most games', most],
          ['Fewest games', fewest],
        ].map(([title, teams]) => (
          <div key={title as string} className="table-wrap">
            <table className="grid" aria-label={title as string}>
              <thead>
                <tr>
                  <th scope="col">{title as string}</th>
                  {weekHeaders(s)}
                  <th scope="col" className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {(teams as ScheduleResponse['teams']).map((t) => (
                  <tr key={t.team}>
                    <th scope="row">{t.team}</th>
                    {t.games.map((g, i) => (
                      <td key={s.periods[i]?.period ?? i} className="num">
                        <Pips games={g} max={maxes[i] ?? 0} />
                      </td>
                    ))}
                    <td className="num">
                      <b>{t.total}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <PlayerTable label="Your players" rows={s.mine} s={s} maxes={maxes} />
      <PlayerTable label="Free agents by value × games" rows={s.free_agents} s={s} maxes={maxes} />
    </>
  )
}
