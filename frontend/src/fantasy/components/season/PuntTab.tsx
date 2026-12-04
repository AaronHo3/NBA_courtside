import { api as defaultApi, type ApiClient } from '../../api/client'
import type { PuntScenarioView, SeasonPuntResponse } from '../../api/types'
import { categoryLabel, fmtPct } from '../../lib/format'
import { useInsight } from '../../lib/useInsight'
import { useSeasonStore } from '../../store/seasonStore'
import { StatCard, StatRow } from '../ui/StatCard'
import { ErrorState, LoadingState } from '../ui/States'

const signedPct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtPct(Math.abs(v))}`

interface PuntTabProps {
  sessionId: string
  client?: ApiClient
}

/** Would giving up a category on purpose win more weeks? One plan per category, scored with every category in play. */
export function PuntTab({ sessionId, client = defaultApi }: PuntTabProps) {
  const punt = useInsight(() => client.seasonPunt(sessionId), `punt:${sessionId}`)
  if (punt.status === 'error') return <ErrorState title="Could not run the punt finder">{punt.error}</ErrorState>
  if (!punt.data) return <LoadingState title="Trying a plan for every punt (a few seconds)" />
  return <Punts r={punt.data} />
}

function verdict(r: SeasonPuntResponse): string {
  const balanced = r.scenarios[0]
  const best = r.scenarios.slice(1).reduce<PuntScenarioView | null>((m, s) => (!m || s.win_prob > m.win_prob ? s : m), null)
  if (!best || best.win_prob <= balanced.win_prob + 0.005) {
    return `Don't punt: the balanced plan wins the most weeks (${fmtPct(balanced.win_prob)}).`
  }
  return `Punting ${best.punt} wins more weeks: ${fmtPct(best.win_prob)} against ${fmtPct(balanced.win_prob)} for the balanced plan.`
}

function rankDetail(r: SeasonPuntResponse, keys: string[]): string {
  return keys.length ? keys.map((k) => `${k} ${r.needs.ranks[k]}`).join(' · ') + ` of ${r.needs.n_teams} teams` : 'no clear one'
}

function Punts({ r }: { r: SeasonPuntResponse }) {
  const cats = useSeasonStore((s) => s.overview?.league_categories)
  const label = (k: string | null | undefined) => (k ? categoryLabel(k, cats) : 'Balanced (no punt)')
  return (
    <div className="stack punt-tab" data-testid="punt-tab">
      <p className="compare-verdict" data-testid="punt-verdict">
        {verdict(r)}
      </p>
      <StatRow>
        <StatCard label="Week-win chance now" value={fmtPct(r.baseline.win_prob)} detail={`${r.baseline.expected_cats.toFixed(1)} categories a week on average`} />
        <StatCard label="Your weakest" value={r.needs.weak[0] ? label(r.needs.weak[0]) : '—'} detail={rankDetail(r, r.needs.weak)} tone="amber" />
        <StatCard label="Your strongest" value={r.needs.strong[0] ? label(r.needs.strong[0]) : '—'} detail={rankDetail(r, r.needs.strong)} tone="good" />
      </StatRow>
      <div className="table-wrap">
        <table className="grid" aria-label="Punt plans">
          <thead>
            <tr>
              <th scope="col">Plan</th>
              <th scope="col" className="num" title="Average chance to win a week against every other team, every category in play">Win a week</th>
              <th scope="col" className="num">vs now</th>
              <th scope="col" className="num" title="The same chance if the punted category is lost every week">Conceding it</th>
              <th scope="col">Moves</th>
            </tr>
          </thead>
          <tbody>
            {r.scenarios.map((s) => (
              <tr key={s.punt ?? 'balanced'} className={s.punt === null ? 'mine' : undefined}>
                <th scope="row">{s.punt ? `Punt ${label(s.punt)}` : label(null)}</th>
                <td className="num">
                  <b>{fmtPct(s.win_prob)}</b>
                </td>
                <td className={`num ${s.delta_vs_baseline > 0.0005 ? 'pos' : s.delta_vs_baseline < -0.0005 ? 'neg' : 'muted'}`}>{signedPct(s.delta_vs_baseline)}</td>
                <td className="num muted">{s.punt ? fmtPct(s.plan_win_prob) : '—'}</td>
                <td>{s.swaps.length ? s.swaps.map((w) => `add ${w.add.name} for ${w.drop.name}`).join('; ') : <span className="muted">no free agent helps</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-wrap">
        <table className="grid" aria-label="Category chances now">
          <thead>
            <tr>
              <th scope="col">Chance to win each category now</th>
              {r.keys.map((k) => (
                <th key={k} scope="col" className="num">
                  {label(k)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Average over opponents</th>
              {r.keys.map((k) => (
                <td key={k} className={`num ${r.baseline.cat_win_prob[k] >= 0.55 ? 'pos' : r.baseline.cat_win_prob[k] <= 0.45 ? 'neg' : ''}`}>
                  {fmtPct(r.baseline.cat_win_prob[k])}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {r.notes.map((n) => (
        <p key={n} className="muted">
          {n}
        </p>
      ))}
    </div>
  )
}
