import { Link } from 'react-router-dom'
import { useId } from 'react'
import { Portrait } from '@/components/game/Portrait'
import { tierFor, tierSlug } from '@/components/game/tiers'
import { useNbaRatings, usePlayer } from '@/hooks/useApi'
import { nbaRatingHelp } from '@/lib/nbaRating'
import { nbaHeadshotUrl } from '@/components/ui/identity'
import type { ZoneSummary } from '@/lib/types'
import type { Subject } from './state'

interface Split { label: string; value: string }

/** Provider zones beyond the arc ("Left Corner 3", "Above the Break 3", "Backcourt"). */
const isThree = (zone: string) => /\b3\b/.test(zone) || zone === 'Backcourt'

/** FG%, 3P% and FGA summed from the zone rows, so they follow the same filters as the court. */
export function shootingSplits(zones: ZoneSummary[]): Split[] {
  const sum = (rows: ZoneSummary[]) => rows.reduce((a, z) => ({ fga: a.fga + z.fga, fgm: a.fgm + z.fgm }), { fga: 0, fgm: 0 })
  const pct = ({ fga, fgm }: { fga: number; fgm: number }) => (fga > 0 ? `${((fgm / fga) * 100).toFixed(1)}%` : '—')
  const all = sum(zones)
  return [
    { label: 'FG%', value: pct(all) },
    { label: '3P%', value: pct(sum(zones.filter((z) => isThree(z.zone)))) },
    { label: 'FGA', value: all.fga.toLocaleString() },
  ]
}

interface ShooterBannerProps {
  subject: Subject
  label: string
  zones: ZoneSummary[]
}

/** The broadcast strip above the court: who is shooting, their OVR, and the headline splits. */
export function ShooterBanner({ subject, label, zones }: ShooterBannerProps) {
  const uid = useId()
  const isPlayer = subject.kind === 'player'
  const player = usePlayer(isPlayer ? subject.id : null)
  const ratings = useNbaRatings(subject.season)
  const bio = player.data?.data.bio
  const stints = (player.data?.data.timeline ?? []).filter((t) => t.season === subject.season)
  const team = stints.length ? stints[stints.length - 1].team_abbreviation : null
  const name = isPlayer ? bio?.full_name ?? label : label
  const ovr = isPlayer ? ratings.get(subject.id)?.ovr ?? null : null
  const tier = tierFor(ovr)
  const meta = isPlayer ? [team, bio?.position].filter(Boolean).join(' · ') : `Team · ${subject.season}`

  return (
    <section aria-label="Shooter" className={`gx-card--tier-${tierSlug(tier)} grid items-end gap-x-6 gap-y-4 border-y border-line py-3 md:grid-cols-[auto_minmax(0,1fr)_auto]`}>
      <div className="flex items-end gap-4">
        {isPlayer && (
          <div className="relative -mb-3 h-[112px] w-[150px] shrink-0 overflow-hidden" aria-hidden="true">
            <Portrait name={name} espnId={null} team={team} src={nbaHeadshotUrl(subject.id)} variant="cutout" />
          </div>
        )}
        <div className="min-w-0 pb-1">
          {isPlayer && (
            <p className="flex items-center gap-2.5">
              <span aria-label={`NBA OVR ${ovr ?? 'unrated'}`} title={nbaRatingHelp(ratings.meta)} className="display-x inline-grid h-9 min-w-9 place-items-center rounded-[8px] px-1.5 text-[22px] leading-none" style={{ background: 'var(--gx-card-ink)', color: '#0b0e12' }}>{ovr ?? '—'}</span>
              <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-2">{tier ?? 'Unrated'}</span>
            </p>
          )}
          <h2 className="display-x mt-1 truncate text-[34px] leading-none text-ink sm:text-[44px]">{name}</h2>
          <p className="mt-1 text-[13px] font-semibold uppercase tracking-[0.12em] text-ink-2">
            {meta}
            {isPlayer && <> · <Link to={`/players/${subject.id}?season=${encodeURIComponent(subject.season)}`} className="text-accent normal-case tracking-normal hover:underline">Open profile<span className="sr-only"> ({name} profile)</span> →</Link></>}
          </p>
        </div>
      </div>
      <span className="hidden md:block" />
      <dl className="grid grid-cols-3 divide-x divide-line pb-1">
        {shootingSplits(zones).map((s, i) => (
          <div key={s.label} className="flex flex-col gap-1 px-5 first:pl-0 md:first:pl-5">
            <dt id={`${uid}-${i}`} className="text-[13px] font-semibold uppercase tracking-[0.1em] text-ink-2">{s.label}</dt>
            <dd aria-labelledby={`${uid}-${i}`} className="display-x text-[34px] leading-none text-ink sm:text-[42px]">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
