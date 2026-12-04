import { api as defaultApi, type ApiClient } from '../../api/client'
import type { ActualLineView, CategoryDef, ComparePlayerView, SeasonCompareResponse } from '../../api/types'
import { categoryLabel, fmtNum, fmtRate, fmtSigned } from '../../lib/format'
import { replaceHashQuery, useHashQuery } from '../../lib/hashQuery'
import { useInsight } from '../../lib/useInsight'
import { useDraftStore } from '../../store/draftStore'
import { useSeasonStore } from '../../store/seasonStore'
import { PlayerCard } from '../../../components/game/PlayerCard'
import { fantasyCardProps } from '../../lib/cardProps'
import { PlayerIdentity } from '../ui/PlayerIdentity'
import { EmptyState, ErrorState, LoadingState } from '../ui/States'
import { PlayerSearch } from './PlayerSearch'

const LINE_STATS: Array<[string, string]> = [
  ['MIN', 'MIN'],
  ['PTS', 'PTS'],
  ['REB', 'REB'],
  ['AST', 'AST'],
  ['STL', 'STL'],
  ['BLK', 'BLK'],
  ['FG3M', '3PM'],
]

interface CompareTabProps {
  sessionId: string
  client?: ApiClient
}

/** Two players side by side for your team: category by category, weighted by what the team needs. */
export function CompareTab({ sessionId, client = defaultApi }: CompareTabProps) {
  const snapshotId = useDraftStore((s) => s.snapshotId)
  const q = useHashQuery()
  const a = q.a || null
  const b = q.b || null
  const result = useInsight(a && b && a !== b ? () => client.seasonCompare(sessionId, a, b) : null, `cmp:${sessionId}:${a}:${b}`)
  return (
    <div className="stack compare-tab" data-testid="compare-tab">
      <div className="filter-bar">
        <PlayerSearch label="Player A" snapshotId={snapshotId} sessionId={sessionId} selected={a} onPick={(p) => replaceHashQuery({ a: p.player_id })} client={client} />
        <PlayerSearch label="Player B" snapshotId={snapshotId} sessionId={sessionId} selected={b} onPick={(p) => replaceHashQuery({ b: p.player_id })} client={client} />
      </div>
      {(!a || !b) && <EmptyState title="Pick two players">Search for anyone: your players, free agents or another team's. The comparison weighs each category by how much your team needs it.</EmptyState>}
      {a && b && a === b && <EmptyState title="Pick two different players" />}
      {result.status === 'error' && <ErrorState title="Could not compare">{result.error}</ErrorState>}
      {result.status === 'loading' && !result.data && <LoadingState title="Comparing" />}
      {result.data && a && b && <Comparison r={result.data} />}
    </div>
  )
}

function owner(p: ComparePlayerView, names: Record<string, string>): string {
  if (!p.owner_id) return 'free agent'
  return `${names[p.owner_id] ?? p.owner_id}${p.on_ir ? ' · IR' : ''}`
}

function lineCells(line: ActualLineView | null | undefined) {
  return (
    <>
      {LINE_STATS.map(([k]) => (
        <td key={k} className="num">
          {line ? fmtNum(line.per_game[k], 1) : '—'}
        </td>
      ))}
      <td className="num">{line ? fmtRate(line.fg_pct) : '—'}</td>
      <td className="num">{line ? fmtRate(line.ft_pct) : '—'}</td>
    </>
  )
}

const signed = (v: number) => fmtSigned(v, 2)

/** Need-weighted per-game value for one category: z × the weight your team's rank puts on it. */
function weighted(p: ComparePlayerView, r: SeasonCompareResponse, k: string): number {
  return (p.z[k] ?? 0) * (r.needs.weights[k] ?? 1)
}

function sideClass(mine: number, theirs: number): string {
  return mine > theirs ? 'gx-lead' : mine < theirs ? 'gx-trail' : ''
}

/** Opposing bars per category, sized by need-weighted value on one shared scale; the leader side is teal, the other coral. */
function VsBars({ r, a, b, cats }: { r: SeasonCompareResponse; a: ComparePlayerView; b: ComparePlayerView; cats: CategoryDef[] }) {
  const rows = r.keys.map((k) => ({ k, va: weighted(a, r, k), vb: weighted(b, r, k) }))
  const scale = Math.max(0.0001, ...rows.flatMap((x) => [Math.abs(x.va), Math.abs(x.vb)]))
  const pct = (v: number) => `${(Math.abs(v) / scale) * 100}%`
  const weak = new Set(r.needs.weak)
  return (
    <ul className="vs-bars" aria-label="Need-weighted value by category">
      {rows.map(({ k, va, vb }) => (
        <li key={k} className="vs-row" data-testid={`vs-row-${k}`} aria-label={`${categoryLabel(k, cats)}: ${a.player.name} ${signed(va)}, ${b.player.name} ${signed(vb)}`}>
          <span className="vs-val vs-val-a gx-digits" aria-hidden="true">{signed(va)}</span>
          <span className="vs-track vs-track-a" aria-hidden="true">
            <span data-testid={`vs-bar-${k}-a`} className={`vs-bar ${sideClass(va, vb)}${va < 0 ? ' vs-neg' : ''}`} style={{ width: pct(va) }} />
          </span>
          <span className="vs-cat" aria-hidden="true">
            {categoryLabel(k, cats)}
            {weak.has(k) && <span className="vs-need">need</span>}
          </span>
          <span className="vs-track vs-track-b" aria-hidden="true">
            <span data-testid={`vs-bar-${k}-b`} className={`vs-bar ${sideClass(vb, va)}${vb < 0 ? ' vs-neg' : ''}`} style={{ width: pct(vb) }} />
          </span>
          <span className="vs-val vs-val-b gx-digits" aria-hidden="true">{signed(vb)}</span>
        </li>
      ))}
    </ul>
  )
}

function Comparison({ r }: { r: SeasonCompareResponse }) {
  const overview = useSeasonStore((s) => s.overview)
  const names = overview?.manager_names ?? {}
  const cats = overview?.league_categories
  const [pa, pb] = r.players
  const weak = new Set(r.needs.weak)
  const openDrawer = useDraftStore((s) => s.openDrawer)
  const card = (p: ComparePlayerView) => (
    <PlayerCard
      {...fantasyCardProps(p.player)}
      owner={owner(p, names)}
      stats={[{ label: 'For your team', value: fmtSigned(p.need_value, 2) }]}
      onOpen={() => openDrawer(p.player.player_id)}
    />
  )
  return (
    <>
      <p className="compare-verdict" data-testid="compare-verdict">
        {r.verdict}
      </p>
      <div className="vs-cards">
        {card(pa)}
        <span className="vs-badge" aria-hidden="true">VS</span>
        {card(pb)}
      </div>
      <VsBars r={r} a={pa} b={pb} cats={cats ?? []} />
      <p className="muted vs-caption">Bar length is the size of the value; faded bars are negative.</p>
      <div className="table-wrap">
        <table className="grid" aria-label="Value">
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col" className="num" title="Per-game value with every category weighted 1">Value / game</th>
              <th scope="col" className="num" title="Per-game value with each category weighted by your team's need (0.5 where you lead the league, 1.5 where you are last)">For your team</th>
              <th scope="col" className="num" title="The same per-game value on the preseason projection, before this season's minutes and rates">Preseason model</th>
              <th scope="col" className="num">Rostered</th>
            </tr>
          </thead>
          <tbody>
            {[pa, pb].map((p) => (
              <tr key={p.player.player_id}>
                <th scope="row">
                  <PlayerIdentity name={p.player.name} team={p.player.team} positions={p.player.eligible_positions} espnId={p.player.espn_id} size={28} meta={owner(p, names)} />
                </th>
                <td className="num">{fmtSigned(p.value, 2)}</td>
                <td className="num">
                  <b>{fmtSigned(p.need_value, 2)}</b>
                </td>
                <td className="num muted">{fmtSigned(p.preseason_value, 2)}</td>
                <td className="num">{p.percent_owned == null ? '—' : `${fmtNum(p.percent_owned, 0)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-wrap">
        <table className="grid" aria-label="By category">
          <thead>
            <tr>
              <th scope="col">Per game, z</th>
              {r.keys.map((k) => (
                <th key={k} scope="col" className="num" title={`Your rank ${r.needs.ranks[k]} of ${r.needs.n_teams} · weight ${r.needs.weights[k]}`}>
                  {categoryLabel(k, cats)}
                  {weak.has(k) && <span className="badge warn">need</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[pa, pb].map((p) => (
              <tr key={p.player.player_id}>
                <th scope="row">{p.player.name}</th>
                {r.keys.map((k) => (
                  <td key={k} className="num">
                    {fmtSigned(p.z[k], 2)}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">{pa.player.name} − {pb.player.name}</th>
              {r.keys.map((k) => (
                <td key={k} className={`num ${r.delta[k] > 0 ? 'pos' : r.delta[k] < 0 ? 'neg' : ''}`}>
                  {fmtSigned(r.delta[k], 2)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="table-wrap">
        <table className="grid" aria-label="Actual per game">
          <thead>
            <tr>
              <th scope="col">Actual per game</th>
              <th scope="col" className="num">G</th>
              {LINE_STATS.map(([k, label]) => (
                <th key={k} scope="col" className="num">
                  {label}
                </th>
              ))}
              <th scope="col" className="num">FG%</th>
              <th scope="col" className="num">FT%</th>
            </tr>
          </thead>
          <tbody>
            {[pa, pb].flatMap((p) => [
              <tr key={`${p.player.player_id}-s`}>
                <th scope="row">{p.player.name} · season</th>
                <td className="num">{p.season?.games ?? 0}</td>
                {lineCells(p.season)}
              </tr>,
              <tr key={`${p.player.player_id}-5`} className="muted">
                <th scope="row">last {p.last5?.games ?? 0}</th>
                <td className="num">{p.last5?.games ?? 0}</td>
                {lineCells(p.last5)}
              </tr>,
            ])}
          </tbody>
        </table>
      </div>
      <p className="muted">
        Values use this season's minutes and per-minute production blended with the projection
        {pa.rate_weight != null ? ` (${pa.player.name}: ${fmtNum(pa.rate_weight * 100, 0)}% this season over ${pa.rate_games} games)` : ''}. Your team ranks: {r.keys.map((k) => `${categoryLabel(k, cats)} ${r.needs.ranks[k]}`).join(' · ')} of {r.needs.n_teams}.
      </p>
    </>
  )
}
