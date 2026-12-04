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

function PlanPanel({ s, title }: { s: PuntScenarioView; title: string }) {
  const delta = s.delta_vs_baseline
  const meterLabel = `${title}: chance to win a week`
  return (
    <li className={`punt-plan${s.punt === null ? ' mine' : ''}`} data-testid="punt-plan">
      <h3 className="punt-plan-title">{title}</h3>
      <div className="punt-plan-meter">
        <meter className="punt-meter" min={0} max={1} value={s.plan_win_prob} aria-label={meterLabel}>
          {fmtPct(s.plan_win_prob)}
        </meter>
        <b className="punt-plan-pct">{fmtPct(s.plan_win_prob)}</b>
      </div>
      <p className="muted punt-plan-note">{s.punt ? 'chance to win a week with it conceded every week' : 'chance to win a week, every category in play'}</p>
      <dl className="punt-plan-facts">
        <div>
          <dt title="Average chance to win a week against every other team, every category in play">Win a week</dt>
          <dd>{fmtPct(s.win_prob)}</dd>
        </div>
        <div>
          <dt>vs now</dt>
          <dd className={delta > 0.0005 ? 'pos' : delta < -0.0005 ? 'neg' : 'muted'}>{signedPct(delta)}</dd>
        </div>
      </dl>
      <p className="punt-plan-moves">{s.swaps.length ? s.swaps.map((w) => `add ${w.add.name} for ${w.drop.name}`).join('; ') : <span className="muted">no free agent helps</span>}</p>
    </li>
  )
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
      <ul className="punt-plans" aria-label="Punt plans">
        {r.scenarios.map((s) => (
          <PlanPanel key={s.punt ?? 'balanced'} s={s} title={s.punt ? `Punt ${label(s.punt)}` : label(null)} />
        ))}
      </ul>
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
