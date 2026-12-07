import { useMemo } from 'react'
import { TrendChart } from '@/components/game/TrendChart'
import { Panel } from '@/components/ui'
import { useNbaTrends } from '@/hooks/useApi'
import { NBA_TREND_RATING, nbaTrendSeries } from '@/lib/nbaTrends'
import { rankLabel, rankMap } from '@/components/game/trends'

/** This player's NBA OVR trend for the season, with the rest of his position faint behind. Hidden without points. */
export function OvrTrendPanel({ playerId, season }: { playerId: number; season: string | undefined }) {
  const q = useNbaTrends(season)
  const rows = q.data?.data
  const meta = q.data?.meta
  const all = useMemo(() => nbaTrendSeries(rows ?? []), [rows])
  const me = all.find((s) => s.id === String(playerId))
  if (!meta || (season && meta.season !== season) || !me || me.points.length === 0) return null
  const latest = meta.latest_date ?? ''
  const position = me.positions[0] ?? null
  const rank = rankMap(all, position, latest).get(me.id)
  const context = position ? all.filter((s) => s.id !== me.id && s.positions.includes(position)) : []
  return (
    <Panel question={`How has his ${NBA_TREND_RATING} moved this season?`} method={meta.label}>
      {rank && <p className="mb-2 text-sm text-ink-2">{rankLabel(rank, position)} on the latest date</p>}
      <TrendChart label={NBA_TREND_RATING} dates={meta.dates} series={[me]} context={context} height={200} />
    </Panel>
  )
}
