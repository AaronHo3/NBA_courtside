import { api as defaultApi, type ApiClient } from '../../api/client'
import type { AlertView, BriefResponse } from '../../api/types'
import { fmtCategoryValue, fmtSigned } from '../../lib/format'
import { setHashQuery } from '../../lib/hashQuery'
import { useInsight } from '../../lib/useInsight'
import { useDraftStore } from '../../store/draftStore'
import { StatCard, StatRow } from '../ui/StatCard'
import { EmptyState, ErrorState, LoadingState } from '../ui/States'

const ALERT_LABEL: Record<AlertView['kind'], string> = {
  injury: 'Injury',
  returned: 'Back',
  status_return: 'Cleared',
  minutes_up: 'Minutes up',
}

interface TodayTabProps {
  sessionId: string
  client?: ApiClient
}

/** The morning brief on screen: this week's score, today's games, injuries, alerts and the best pickups. */
export function TodayTab({ sessionId, client = defaultApi }: TodayTabProps) {
  const brief = useInsight(() => client.seasonBrief(sessionId), `brief:${sessionId}`)
  if (brief.status === 'error') return <ErrorState title="Could not load today's brief">{brief.error}</ErrorState>
  if (!brief.data) return <LoadingState title="Reading this week's score and today's games" />
  return <Brief b={brief.data} />
}

/** The brief's lines minus what the cards and lists below already show (alerts, injuries, pickups). */
function summaryLines(b: BriefResponse): string[] {
  const shown = new Set(b.alerts.map((a) => a.message))
  return b.lines.filter((l) => !shown.has(l) && !l.startsWith('Injuries:') && !l.startsWith('Best pickup:'))
}

function Brief({ b }: { b: BriefResponse }) {
  const openDrawer = useDraftStore((s) => s.openDrawer)
  const compare = (a: string, other: string) => setHashQuery({ tab: 'compare', a, b: other }, { push: true })
  const [won, lost, tied] = b.record ?? [0, 0, 0]
  return (
    <div className="stack today-tab" data-testid="today-tab">
      <h3 className="today-headline">{b.headline}</h3>
      <StatRow>
        <StatCard label="This week" value={b.record ? `${won}-${lost}${tied ? `-${tied}` : ''}` : '—'} detail={b.opponent ? `vs ${b.opponent}` : 'no matchup'} tone={won > lost ? 'good' : lost > won ? 'bad' : 'neutral'} />
        <StatCard label="Playing today" value={`${b.playing_today.length} / ${b.slots}`} detail="your players with a game · active slots" tone={b.playing_today.length > b.slots ? 'amber' : 'neutral'} />
        <StatCard label="Injured" value={String(b.injured.length)} detail={b.injured.map((p) => p.name).join(', ') || 'nobody'} tone={b.injured.length ? 'amber' : 'neutral'} />
      </StatRow>
      <ul className="brief-lines" aria-label="Brief">
        {summaryLines(b).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {b.categories.length > 0 && (
        <div className="table-wrap">
          <table className="grid" aria-label="This week by category">
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col" className="num">You</th>
                <th scope="col" className="num">{b.opponent ?? 'Opponent'}</th>
                <th scope="col">Leader</th>
              </tr>
            </thead>
            <tbody>
              {b.categories.map((c) => (
                <tr key={c.key}>
                  <th scope="row">{c.label}</th>
                  <td className="num">{fmtCategoryValue(c.key, c.mine)}</td>
                  <td className="num">{fmtCategoryValue(c.key, c.theirs)}</td>
                  <td className={c.leader === 'me' ? 'pos' : c.leader === 'them' ? 'neg' : 'muted'}>
                    {c.leader === 'me' ? 'You' : c.leader === 'them' ? 'Them' : 'Tied'}
                    {c.close && <span className="badge warn">close</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <section aria-label="Alerts" className="stack">
        <h4 className="section-title">Alerts</h4>
        {b.alerts.length === 0 ? (
          <EmptyState title="Nothing new">No returns, injuries or minutes jumps among your players and the useful free agents.</EmptyState>
        ) : (
          <ul className="alert-list">
            {b.alerts.map((a) => (
              <li key={`${a.kind}-${a.player.player_id}`} className={a.mine ? 'mine' : undefined}>
                <span className={`badge ${a.kind === 'injury' ? 'error' : 'ok'}`}>{ALERT_LABEL[a.kind]}</span>{' '}
                <button type="button" className="link" onClick={() => openDrawer(a.player.player_id)}>
                  {a.player.name}
                </button>{' '}
                <span className="muted">{a.message.replace(a.player.name, '').trim()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {b.pickups.length > 0 && (
        <section aria-label="Best pickups" className="stack">
          <h4 className="section-title">Best pickups for your needs</h4>
          <ul className="alert-list">
            {b.pickups.map((p) => (
              <li key={p.add.player_id}>
                Add <b>{p.add.name}</b> for {p.drop.name} <span className="pos">{fmtSigned(p.need_gain, 2)}</span> a game{' '}
                <button type="button" className="link" onClick={() => compare(p.add.player_id, p.drop.player_id)}>
                  Compare
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
