import { Fragment } from 'react'
import type { PerformerRow } from '../../api/types'

interface NotPlottedProps {
  /** Players who played but have no projection baseline (over_expected is null). */
  rows: PerformerRow[]
  onSelect: (playerId: string) => void
}

/**
 * Names the players an expectation chart leaves out, so nobody vanishes silently (DEC-29: a prior is not a baseline).
 * Each name opens the player, whose actual numbers are still counted everywhere else on the page.
 */
export function NotPlotted({ rows, onSelect }: NotPlottedProps) {
  if (!rows.length) return null
  return (
    <p className="not-plotted muted small-text" data-testid="not-plotted">
      Not plotted:{' '}
      {rows.map((r, i) => (
        <Fragment key={r.player.player_id}>
          {i > 0 && ', '}
          <button type="button" className="player-link" onClick={() => onSelect(r.player.player_id)}>
            {r.player.name}
          </button>{' '}
          ({r.games} GP)
        </Fragment>
      ))}
      . {rows.length === 1 ? 'He has' : 'They have'} only a placeholder projection from draft rank, which is not counted as an expectation; {rows.length === 1 ? 'his' : 'their'} actual contribution still counts in the totals, heatmap and table.
    </p>
  )
}
