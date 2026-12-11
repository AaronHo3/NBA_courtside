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
    return <p className="text-xs text-ink-3">Click a marker or a table row to select a player.</p>
  }
  const value = (key: string) => `${formatWithUnit(row[key], getMetric(key))} ${metricLabelWithNorm(getMetric(key), key, normalization)}`
  const blocked = !inCompare && compareFull
  // Plotly hover cannot render React, so the card lives here: the hovered player while hovering, else the selected one.
  const cardRow = hoverRow ?? row
  return (
    <div data-testid="explorer-selection" role="region" aria-label="Selected player" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[var(--radius-control)] border border-line bg-raised px-3 py-2">
      <PlayerCard
        {...nbaCardProps(cardRow, ratings.get(cardRow.player_id), ratings.meta, isDemo)}
        size="full"
        onOpen={() => navigate(`/players/${cardRow.player_id}?season=${encodeURIComponent(season)}`)}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm font-medium text-ink">{row.full_name}{cardRow !== row && <span className="ml-2 text-xs font-normal text-ink-3">(card: {cardRow.full_name}, hovered)</span>}</p>
        <p className="text-xs text-ink-2 tnum">
          {value(x)} · {value(y)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={inCompare ? 'default' : 'primary'}
          disabled={blocked}
          title={blocked ? 'Comparison group is full (6)' : undefined}
          onClick={() => onToggleCompare(row)}
        >
          {inCompare ? 'Remove from compare' : 'Add to compare'}
        </Button>
        <LinkButton size="sm" to={`/players/${row.player_id}?season=${encodeURIComponent(season)}`}>Open profile →</LinkButton>
        <Button size="sm" variant="ghost" onClick={onClear} aria-label="Clear selection">×</Button>
      </div>
    </div>
  )
}
