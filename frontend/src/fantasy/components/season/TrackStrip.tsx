import type { PredictionView } from '../../api/types'
import { fmtPct } from '../../lib/format'

/** One light per finished prediction in week order: green check when the model called it, red cross when it missed. Text marks, not colour alone. */
export function TrackStrip({ predictions, names }: { predictions: PredictionView[]; names: Record<string, string> }) {
  const finished = predictions.filter((p) => p.correct !== null && p.correct !== undefined).sort((a, b) => a.period - b.period)
  if (finished.length === 0) return null
  const hits = finished.filter((p) => p.correct).length
  return (
    <div className="track-strip" data-testid="track-strip">
      <div className="track-lights">
        {finished.map((p) => {
          const who = p.predicted_winner ? (names[p.predicted_winner] ?? p.predicted_winner) : 'no pick'
          const label = `Week ${p.period}: predicted ${who}, ${fmtPct(p.p_winner)}, ${p.correct ? 'correct' : 'wrong'}`
          return (
            <span key={`${p.period}-${p.home_manager_id}`} role="img" aria-label={label} title={label} className={`track-light ${p.correct ? 'gx-lead' : 'gx-trail'}`}>
              {p.correct ? '✓' : '✗'}
            </span>
          )
        })}
      </div>
      <span className="muted">{hits} of {finished.length} correct</span>
    </div>
  )
}
