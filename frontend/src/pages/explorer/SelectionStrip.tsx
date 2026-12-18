import { useNavigate } from 'react-router-dom'
import { PlayerCard } from '@/components/game/PlayerCard'
import { Button, LinkButton } from '@/components/ui'
import { useNbaRatings, useStatus } from '@/hooks/useApi'
import { nbaCardProps } from '@/lib/nbaRating'
import { metricLabelWithNorm } from '@/lib/format'
import type { Metric, Normalization, PlayerRow } from '@/lib/types'
import { formatWithUnit } from './helpers'

export interface SelectionStripProps {
  row: PlayerRow | null
  /** The row under the pointer (chart or table); its card replaces the selected one while hovering. */
  hoverRow?: PlayerRow | null
  season: string
  getMetric: (key: string) => Metric | undefined
  normalization: Normalization
  x: string
  y: string
  inCompare: boolean
  compareFull: boolean
  onToggleCompare: (row: PlayerRow) => void
  onClear: () => void
}

/** The act half of select-then-act: who is selected, its plotted values, and the two things you can do with it. */
export function SelectionStrip({ row, hoverRow = null, season, getMetric, normalization, x, y, inCompare, compareFull, onToggleCompare, onClear }: SelectionStripProps) {
  const navigate = useNavigate()
  const ratings = useNbaRatings(season)
  const isDemo = useStatus().data?.data.is_demo
  if (!row) {
    return (
      <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 rounded-[var(--radius-panel)] border border-dashed border-line-strong p-4 text-center">
        <p className="display-x text-[22px] text-ink-2">No player selected</p>
        <p className="text-xs text-ink-3">Click a marker or a table row to select a player.</p>
      </div>
    )
  }
  const metric = (key: string) => metricLabelWithNorm(getMetric(key), key, normalization)
  const blocked = !inCompare && compareFull
  // Plotly hover cannot render React, so the card lives here: the hovered player while hovering, else the selected one.
  const cardRow = hoverRow ?? row
  return (
    <div data-testid="explorer-selection" role="region" aria-label="Selected player" className="flex flex-col gap-3">
      <div className="[--gx-card-w:100%]">
        <PlayerCard
          {...nbaCardProps(cardRow, ratings.get(cardRow.player_id), ratings.meta, isDemo)}
          size="full"
          onOpen={() => navigate(`/players/${cardRow.player_id}?season=${encodeURIComponent(season)}`)}
        />
      </div>
      {cardRow !== row && <p className="text-xs text-ink-3">Card: {cardRow.full_name} (hovered). Selected: {row.full_name}</p>}
      <dl className="grid grid-cols-2 divide-x divide-line rounded-[var(--radius-control)] border border-line">
        {[x, y].map((key) => (
          <div key={key} className="flex min-w-0 flex-col gap-0.5 px-3 py-2">
            <dd className="display-x text-[30px] leading-none text-ink tnum">{formatWithUnit(row[key], getMetric(key))}</dd>
            <dt className="truncate text-xs text-ink-3" title={metric(key)}>{metric(key)}</dt>
          </div>
        ))}
      </dl>
      <p className="sr-only">{row.full_name}: {formatWithUnit(row[x], getMetric(x))} {metric(x)} · {formatWithUnit(row[y], getMetric(y))} {metric(y)}</p>
      <Button
        variant={inCompare ? 'default' : 'primary'}
        disabled={blocked}
        title={blocked ? 'Comparison group is full (6)' : undefined}
        onClick={() => onToggleCompare(row)}
        className="h-11 w-full justify-center text-[15px] font-semibold"
      >
        {inCompare ? 'Remove from compare' : <><span aria-hidden="true">+ </span>Add to compare</>}
      </Button>
      <div className="flex items-center justify-between gap-2">
        <LinkButton size="sm" to={`/players/${row.player_id}?season=${encodeURIComponent(season)}`}>Open profile →</LinkButton>
        <Button size="sm" variant="ghost" onClick={onClear} aria-label="Clear selection">Clear</Button>
      </div>
    </div>
  )
}
