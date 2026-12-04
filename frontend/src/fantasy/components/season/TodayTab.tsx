import { api as defaultApi, type ApiClient } from '../../api/client'
import { PlayerCard, type CardStat } from '../../../components/game/PlayerCard'
import { Scoreboard } from '../../../components/game/Scoreboard'
import { Ticker, type TickerItem } from '../../../components/game/Ticker'
import type { AlertView, BriefPickupView, BriefResponse, CategoryDef, PlayerView } from '../../api/types'
import { fantasyCardProps } from '../../lib/cardProps'
import { categoryLabel, fmtCategoryValue, fmtSigned } from '../../lib/format'
import { scoreboardForToday } from '../../lib/scoreboardData'
import { setHashQuery } from '../../lib/hashQuery'
import { useInsight } from '../../lib/useInsight'
import { useDraftStore } from '../../store/draftStore'
import { useSeasonStore } from '../../store/seasonStore'
import { ErrorState, LoadingState } from '../ui/States'

const ALERT_KIND: Record<AlertView['kind'], string> = {
  injury: 'OUT',
  returned: 'BACK',
  status_return: 'CLEARED',
  minutes_up: 'MINUTES ▲',
}
const MAX_STATS = 3

interface TodayTabProps {
  sessionId: string
  client?: ApiClient
  /** The signed-in manager, for the scoreboard name. */
  userId?: string
}

/** The morning brief on screen: this week's score, today's games, injuries, alerts and the best pickups. */
export function TodayTab({ sessionId, client = defaultApi, userId }: TodayTabProps) {
  const brief = useInsight(() => client.seasonBrief(sessionId), `brief:${sessionId}`)
  if (brief.status === 'error') return <ErrorState title="Could not load today's brief">{brief.error}</ErrorState>
  if (!brief.data) return <LoadingState title="Reading this week's score and today's games" />
  return <Brief b={brief.data} userId={userId} />
}

/** The brief's lines minus what the cards and lists below already show (alerts, injuries, pickups). */
function summaryLines(b: BriefResponse): string[] {
  const shown = new Set(b.alerts.map((a) => a.message))
  return b.lines.filter((l) => !shown.has(l) && !l.startsWith('Injuries:') && !l.startsWith('Best pickup:'))
}

/** Alerts first, then injured players without an injury alert of their own, as one ticker. */
function tickerItems(b: BriefResponse, open: (id: string) => void): TickerItem[] {
  const alerted = new Set(b.alerts.filter((a) => a.kind === 'injury').map((a) => a.player.player_id))
  const fromAlerts = b.alerts.map((a) => ({
    id: `${a.kind}-${a.player.player_id}`,
    kind: ALERT_KIND[a.kind],
    text: a.message,
    onSelect: () => open(a.player.player_id),
  }))
  const fromInjured = b.injured
    .filter((p) => !alerted.has(p.player_id))
    .map((p) => ({
      id: `injured-${p.player_id}`,
      kind: (p.injury_status ?? 'OUT').toUpperCase(),
      text: [p.name, p.team].filter(Boolean).join(' · '),
      onSelect: () => open(p.player_id),
    }))
  return [...fromAlerts, ...fromInjured]
}

/** The add player's first three league categories that have a per-game value. */
function topStats(p: PlayerView, categories: CategoryDef[]): CardStat[] {
  return categories
    .filter((c) => p.per_game?.[c.key] !== undefined && p.per_game?.[c.key] !== null)
    .slice(0, MAX_STATS)
    .map((c) => ({ label: categoryLabel(c.key, categories), value: fmtCategoryValue(c.key, p.per_game[c.key]) }))
}

function BriefCard({ p, owner, stats, size, onOpen }: { p: PlayerView; owner?: string; stats?: CardStat[]; size?: 'full' | 'mini'; onOpen: () => void }) {
  return (
    <PlayerCard
      {...fantasyCardProps(p)}
      owner={owner}
      stats={stats}
      size={size}
      onOpen={onOpen}
    />
  )
}

function Pickup({ pick, categories, open, compare }: { pick: BriefPickupView; categories: CategoryDef[]; open: (id: string) => void; compare: (a: string, b: string) => void }) {
  return (
    <li className="today-pickup">
      <BriefCard p={pick.add} owner="free agent" stats={topStats(pick.add, categories)} onOpen={() => open(pick.add.player_id)} />
      <div className="today-pickup-gain">
        <span className="pos">{fmtSigned(pick.need_gain, 2)} need</span>
        <button type="button" className="link" onClick={() => compare(pick.add.player_id, pick.drop.player_id)}>
          Compare
        </button>
      </div>
      <BriefCard p={pick.drop} owner="yours" onOpen={() => open(pick.drop.player_id)} />
    </li>
  )
}

function Brief({ b, userId }: { b: BriefResponse; userId?: string }) {
  const openDrawer = useDraftStore((s) => s.openDrawer)
  const overview = useSeasonStore((s) => s.overview)
  const compare = (a: string, other: string) => setHashQuery({ tab: 'compare', a, b: other }, { push: true })
  const myName = (userId && overview?.manager_names[userId]) || 'You'
  const categories = overview?.league_categories ?? []
  const items = tickerItems(b, openDrawer)
  const matchup = overview?.user_matchup?.period === b.period ? overview.user_matchup : null
  const names = (id: string) => (id === userId ? myName : overview?.manager_names[id] ?? id)
  const board = scoreboardForToday(b, myName, matchup, names, userId ?? '', categories)
  return (
    <div className="stack today-tab" data-testid="today-tab">
      <h3 className="today-headline">{b.headline}</h3>
      {board ? <Scoreboard variant="jumbotron" {...board} /> : <p className="muted">No matchup this week.</p>}
      {items.length > 0 ? <Ticker items={items} label="Alerts and injuries" /> : <p className="muted today-no-alerts">No alerts or injuries today.</p>}
      {b.playing_today.length > 0 && (
        <section aria-label="Playing today" className="stack">
          <h4 className="section-title">
            Playing today ({b.playing_today.length} / {b.slots} slots)
          </h4>
          <div className="today-playing">
            {b.playing_today.map((p) => (
              <BriefCard key={p.player_id} p={p} size="mini" onOpen={() => openDrawer(p.player_id)} />
            ))}
          </div>
        </section>
      )}
      {b.pickups.length > 0 && (
        <section aria-label="Best pickups" className="stack">
          <h4 className="section-title">Best pickups for your needs</h4>
          <ul className="today-pickups">
            {b.pickups.map((p) => (
              <Pickup key={p.add.player_id} pick={p} categories={categories} open={openDrawer} compare={compare} />
            ))}
          </ul>
        </section>
      )}
      <ul className="brief-lines" aria-label="Brief">
        {summaryLines(b).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  )
}
