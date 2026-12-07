import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { TrendsBoard } from '@/components/game/TrendsBoard'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge, ErrorState, Loading, Select } from '@/components/ui'
import { useNbaTrends } from '@/hooks/useApi'
import { EARLY_SEASON_NOTE, NBA_TREND_POSITIONS, NBA_TREND_RATING, nbaTrendSeries } from '@/lib/nbaTrends'
import { useParam } from '@/lib/urlState'

export default function Trends() {
  const [season, setSeason] = useParam('season')
  const q = useNbaTrends(season || undefined)
  const navigate = useNavigate()
  const rows = q.data?.data
  const meta = q.data?.meta
  const series = useMemo(() => nbaTrendSeries(rows ?? []), [rows])
  const isDemo = rows?.[0]?.source === 'demo'

  return (
    <>
      <PageHeader
        title="Who is rising, who is falling?"
        lede="NBA OVR rebuilt for every game date this season: the biggest movers, a chart over time and every player with his rank overall and at his position."
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        {meta && meta.seasons.length > 0 && (
          <Select label="Season" value={meta.season ?? ''} onChange={(e) => setSeason(e.target.value || null)}>
            {meta.seasons.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        )}
        {isDemo && <Badge tone="warning">Demo (synthetic)</Badge>}
        {meta && <span className="text-sm text-ink-2">{meta.label}</span>}
      </div>
      {q.error ? (
        <ErrorState error={q.error} retry={() => q.refetch()} />
      ) : q.isLoading || !meta ? (
        <Loading label="Rebuilding the season" />
      ) : (
        <TrendsBoard
          series={series}
          dates={meta.dates}
          positions={[...NBA_TREND_POSITIONS]}
          ratingLabel={NBA_TREND_RATING}
          note={EARLY_SEASON_NOTE}
          onOpen={(id) => navigate(`/players/${id}`)}
          empty={meta.reason ?? undefined}
        />
      )}
    </>
  )
}
