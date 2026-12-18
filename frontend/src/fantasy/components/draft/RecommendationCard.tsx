import type { ReactNode } from 'react'
import { PlayerCard } from '../../../components/game/PlayerCard'
import type { CandidateView, DraftStateView } from '../../api/types'
import { fantasyCardProps } from '../../lib/cardProps'
import { managerName, userIsOnClock } from '../../lib/draftState'
import { fmtNum, fmtRate, isRate, positionsText } from '../../lib/format'
import { tierFor } from '../../../components/game/tiers'
import { selectRecCurrent, selectRefineCurrent, useDraftStore } from '../../store/draftStore'
import { Badge } from '../common/Badge'
import { PlayerName } from '../common/PlayerName'
import { Portrait } from '../performers/Portrait'
import { Tooltip } from '../ui/Tooltip'
import { ImpactBars, type ImpactRow } from './ImpactBars'
import { RecReasons } from './RecReasons'

/** Fixed so refinement, preview and recalculation never move the page under the cursor. */
const CARD_MIN_HEIGHT = '300px'
const NO_NOTES: string[] = []
const KEY_STATS = ['PTS', 'REB', 'AST'] as const
const SHORT_LABEL: Record<string, string> = { FG3M: '3PM', FG_PCT: 'FG%', FT_PCT: 'FT%' }

function impactRows(state: DraftStateView, c: CandidateView): ImpactRow[] {
  return (state.league.categories ?? []).map((cat) => ({
    key: cat.key,
    label: SHORT_LABEL[cat.key] ?? cat.key,
    value: c.contributions[cat.key] ?? null,
    lowerIsBetter: !cat.higher_is_better,
  }))
}

/** "Tyrese Maxey" → "Maxey": the short name the draft button and the why-heading use. */
function lastName(name: string): string {
  const parts = name.trim().split(/\s+/)
  const tail = parts[parts.length - 1] ?? name
  return /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(tail) && parts.length > 2 ? parts[parts.length - 2] : tail
}

/** Per-game line for every league category the projection has: rates as percentages, counts to one decimal. */
function heroStats(state: DraftStateView, c: CandidateView): Array<{ key: string; label: string; value: string }> {
  return (state.league.categories ?? [])
    .filter((cat) => c.per_game[cat.key] != null)
    .map((cat) => ({ key: cat.key, label: SHORT_LABEL[cat.key] ?? cat.key, value: isRate(cat.key) ? fmtRate(c.per_game[cat.key]) : fmtNum(c.per_game[cat.key], 1) }))
}

interface RecommendationCardProps {
  /** Rendered at the right of the header, e.g. the "My team" drawer launcher. */
  headerAside?: ReactNode
}

/** Hero card: who to take now (or the previewed player), projection, value and category impact, one primary action. */
export function RecommendationCard({ headerAside }: RecommendationCardProps) {
  const state = useDraftStore((s) => s.state)
  const rec = useDraftStore((s) => s.rec)
  const recStatus = useDraftStore((s) => s.recStatus)
  const recError = useDraftStore((s) => s.recError)
  const current = useDraftStore(selectRecCurrent)
  const refineNotes = useDraftStore((s) => (selectRefineCurrent(s) && s.refineResult ? s.refineResult.notes : NO_NOTES))
  const pendingCommit = useDraftStore((s) => s.pendingCommit)
  const previewPlayerId = useDraftStore((s) => s.previewPlayerId)
  const previewCandidate = useDraftStore((s) => s.rec?.preview_candidate ?? s.previewCandidate)
  const setPreview = useDraftStore((s) => s.setPreview)
  const toggleCompare = useDraftStore((s) => s.toggleCompare)
  const compareIds = useDraftStore((s) => s.compareIds)
  const commitPick = useDraftStore((s) => s.commitPick)
  const previewing = previewPlayerId !== null && previewCandidate !== null && previewCandidate.player_id === previewPlayerId
  // While recalculating, the last ranking stays on screen (dimmed, not draftable) so the card keeps its shape.
  const h = previewing ? previewCandidate : rec?.highlighted ?? null
  const player = useDraftStore((s) => (h ? s.players[h.player_id] ?? null : null))
  const openDrawer = useDraftStore((s) => s.openDrawer)
  if (!state) return null

  const onClock = userIsOnClock(state)
  // Stale alternatives stay (dimmed) so recalculation never removes rows.
  const alternatives = !previewing && rec && h ? rec.shortlist.filter((a) => a.player_id !== h.player_id).slice(0, 3) : []
  const draftDisabledReason = pendingCommit
    ? 'A pick is still saving.'
    : !current
      ? 'Recalculating for the current board…'
      : !onClock
        ? `${managerName(state, state.on_clock_manager_id)} is on the clock. Record their pick first${previewing ? '.' : '; this is your best pick when your turn comes.'}`
        : null
  const kicker = previewing ? `Previewing ${previewCandidate.name}` : 'Best pick now'
  // The one local pick action (records the pick here; nothing is sent to ESPN), then preview and compare.
  const actions = (hero: boolean) =>
    h && (
      <div className={hero ? 'rec-actions rec-actions--hero' : 'rec-actions'}>
        <button
          type="button"
          className="primary"
          data-testid="rec-draft"
          disabled={draftDisabledReason !== null}
          title={draftDisabledReason ?? `Draft ${h.name} for ${managerName(state, state.league.user_manager_id)}`}
          onClick={() => void commitPick(h.player_id, state.league.user_manager_id)}
        >
          {hero ? <>Draft {lastName(h.name)} <span className="rec-draft-to">to my team</span></> : 'Draft to my team'}
        </button>
        <button type="button" data-testid="rec-preview" onClick={() => setPreview(previewPlayerId === h.player_id ? null : h.player_id, h)} aria-pressed={previewPlayerId === h.player_id}>
          Preview
        </button>
        <button type="button" onClick={() => toggleCompare(h.player_id)} aria-pressed={compareIds.includes(h.player_id)}>
          {compareIds.includes(h.player_id) ? 'In compare' : 'Compare'}
        </button>
      </div>
    )

  return (
    <section className={current ? 'rec-card' : 'rec-card stale'} style={{ minHeight: CARD_MIN_HEIGHT }} aria-labelledby="rec-h" data-testid="rec-card" aria-busy={!current}>
      <div className="rec-top">
        <h3 id="rec-h" className="rec-kicker">
          {kicker}
        </h3>
        {previewing && (
          <button type="button" className="link-button" onClick={() => setPreview(null)}>
            Back to recommendation
          </button>
        )}
        {!current && <Badge testId="rec-updating">recalculating…</Badge>}
        <span className="spacer" />
        {headerAside}
      </div>
      {!current && recStatus === 'error' && (
        <p className="callout error" role="alert">
          Recommendation failed: {recError}
        </p>
      )}
      {!h && !current && recStatus !== 'error' && <p className="muted">Ranking players for the current board…</p>}
      {!h && current && <div className="empty-state">No available players fit your remaining roster.</div>}
      {h && (
        <>
          {player ? (
            <div className="rec-hero">
              <div className="rec-hero-art" data-testid="rec-name" data-player-id={h.player_id}>
                <PlayerCard {...fantasyCardProps(player)} size="hero" onOpen={() => openDrawer(h.player_id)} />
              </div>
              <div className="rec-hero-info">
                <div className="rec-hero-rating">
                  <span className="rec-hero-tier">{tierFor(player.ovr) ?? 'Unrated'}</span>
                  <span className="rec-hero-ovr tnum">{player.ovr != null && !Number.isNaN(player.ovr) ? player.ovr : '—'}</span>
                </div>
                <p className="rec-hero-kicker">{previewing ? 'Preview' : 'Top recommendation'}</p>
                <p className="rec-hero-name">{h.name}</p>
                <div className="rec-sub">
                  <span>
                    {h.team ?? 'FA'} · {positionsText(h.eligible_positions)}
                    {h.slot ? ` · fills ${h.slot === 'BENCH' ? 'bench' : h.slot}` : ''}
                  </span>
                  {!h.completion_ok && <Badge tone="warn">completion risk</Badge>}
                  {!h.eligibility_verified && <Badge tone="warn">eligibility unverified</Badge>}
                  {h.flags.map((f) => (
                    <Badge key={f}>{f}</Badge>
                  ))}
                </div>
                <dl className="rec-hero-stats" aria-label="Projected per game">
                  {heroStats(state, h).map((st) => (
                    <div key={st.key}>
                      <dd className="tnum">{st.value}</dd>
                      <dt>{st.label}</dt>
                    </div>
                  ))}
                </dl>
                {actions(true)}
              </div>
            </div>
          ) : (
            <div className="rec-head">
              <Portrait name={h.name} espnId={null} team={h.team} size={52} />
              <div className="rec-id">
                <div className="rec-name" data-testid="rec-name" data-player-id={h.player_id}>
                  <PlayerName playerId={h.player_id} name={h.name} />
                </div>
                <div className="rec-sub">
                  <span>
                    {h.team ?? 'FA'} · {positionsText(h.eligible_positions)}
                    {h.slot ? ` · fills ${h.slot === 'BENCH' ? 'bench' : h.slot}` : ''}
                  </span>
                  {!h.completion_ok && <Badge tone="warn">completion risk</Badge>}
                  {!h.eligibility_verified && <Badge tone="warn">eligibility unverified</Badge>}
                  {h.flags.map((f) => (
                    <Badge key={f}>{f}</Badge>
                  ))}
                </div>
              </div>
              {actions(false)}
            </div>
          )}
          <p className="rec-why-disabled" data-testid="rec-why">
            {draftDisabledReason ?? ''}
          </p>
          <div className="rec-blocks">
            <section className="rec-block" aria-labelledby="rec-proj-h">
              <h4 id="rec-proj-h">Projected</h4>
              <dl className="rec-stats">
                <div>
                  <dt>GP</dt>
                  <dd className="tnum">{fmtNum(h.games, 0)}</dd>
                </div>
                <div>
                  <dt>MIN</dt>
                  <dd className="tnum">{fmtNum(h.minutes, 1)}</dd>
                </div>
                {KEY_STATS.map((k) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd className="tnum">{fmtNum(h.per_game[k], 1)}</dd>
                  </div>
                ))}
              </dl>
              <p className="rec-block-foot">per game · {h.projection_source}</p>
            </section>
            <section className="rec-block" aria-labelledby="rec-value-h">
              <h4 id="rec-value-h">Fantasy value</h4>
              <Tooltip content="Weighted z above the best player likely to be available at your next pick; ± one standard deviation from the projection model.">
                <span className="rec-value" tabIndex={0}>
                  <span className="tnum">{fmtNum(h.score, 2)}</span> <span className="sd tnum">± {fmtNum(h.value_sd, 2)}</span>
                </span>
              </Tooltip>
              <p className="rec-block-foot">above replacement{h.replacement_name ? ` (${h.replacement_name})` : ''}</p>
              <p className="rec-avail">{h.survival_hint}</p>
            </section>
            <section className="rec-block rec-impact" aria-labelledby="rec-impact-h">
              <h4 id="rec-impact-h">Category impact</h4>
              <ImpactBars rows={impactRows(state, h)} />
            </section>
          </div>
          <RecReasons title={player ? `Why ${lastName(h.name)}?` : undefined} reasons={h.reasons} notes={[...(rec ? rec.notes : NO_NOTES), ...refineNotes]} />
          {alternatives.length > 0 && (
            <div className="rec-alts" aria-label="Alternatives" data-testid="rec-alts">
              <span className="muted">Next best:</span>
              {alternatives.map((a) => (
                <span key={a.player_id}>
                  <PlayerName playerId={a.player_id} name={a.name} />{' '}
                  <span className="muted tnum">
                    {fmtNum(a.score, 2)} · {a.slot ?? '—'}
                    {a.tier === h.tier ? ' · same tier' : ''}
                  </span>
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
