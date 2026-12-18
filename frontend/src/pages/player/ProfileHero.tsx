import { useId, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, LinkButton, Segmented, Select, TeamMark } from '@/components/ui'
import { PlayerCard, type CardStat } from '@/components/game/PlayerCard'
import { tierFor, tierSlug } from '@/components/game/tiers'
import { useNbaRatings, useStatus } from '@/hooks/useApi'
import { NBA_RATING_LABEL, nbaCardProps } from '@/lib/nbaRating'
import { MAX_COMPARE, useCompare } from '@/store/compare'
import { teamColour } from '@/lib/teamColours'
import { FANTASY_RATING_HELP, FANTASY_RATING_LABEL, fantasyHref, useFantasyPlayer } from '@/lib/fantasyBridge'
import type { PlayerProfile } from '@/lib/types'
import { ageFromBirthdate, draftText, seasonLabelFromYear, type TimelineSeason } from './helpers'

type Props = {
  profile: PlayerProfile
  focusSeason: string
  focusTimeline: TimelineSeason | undefined
  playedSeasons: string[]
  onFocusChange: (season: string) => void
  /** Per-game line for the focus season on the card (PTS, REB, AST); empty when the player has no row. */
  cardStats: CardStat[]
}

type RatingChoice = 'nba' | 'fantasy'
const RATING_OPTIONS: Array<{ value: RatingChoice; label: string }> = [
  { value: 'nba', label: NBA_RATING_LABEL },
  { value: 'fantasy', label: FANTASY_RATING_LABEL },
]

type HeroCardProps = { profile: PlayerProfile; season: string; team: string | null; stats: CardStat[]; fantasyOvr: number | null | undefined }

/** The card the banner shows: NBA OVR for the profile season (matching the stats below); Fantasy OVR on a (not persisted) toggle when the copilot knows the player. */
function useHeroCard({ profile, season, team, stats, fantasyOvr }: HeroCardProps) {
  const ratings = useNbaRatings(season)
  const status = useStatus()
  const [choice, setChoice] = useState<RatingChoice>('nba')
  const { bio } = profile
  const nba = nbaCardProps(
    { player_id: bio.player_id, full_name: bio.full_name, team_abbreviation: team, position: bio.position },
    ratings.get(bio.player_id),
    ratings.meta,
    status.data?.data.is_demo,
  )
  const hasFantasy = fantasyOvr !== undefined
  const shown = hasFantasy && choice === 'fantasy' ? { ...nba, ovr: fantasyOvr, ratingLabel: FANTASY_RATING_LABEL, ratingHelp: FANTASY_RATING_HELP, tags: [] } : nba
  const toggle = hasFantasy ? <Segmented<RatingChoice> ariaLabel="Rating" value={choice} onChange={setChoice} options={RATING_OPTIONS} /> : null
  return { card: { ...shown, stats }, toggle }
}

/** Big OVR in a tier-coloured box with the tier name beside it; mirrors the card the banner shows. */
function OvrBadge({ ovr, help }: { ovr: number | null | undefined; help?: string }) {
  const tier = tierFor(ovr)
  const rated = ovr != null && !Number.isNaN(ovr)
  return (
    <span className={`gx-card--tier-${tierSlug(tier)} inline-flex items-center gap-3`} aria-hidden="true">
      <span title={help} className="display-x rounded-[10px] border-2 px-2.5 pb-1 pt-1.5 text-[44px] leading-none" style={{ borderColor: 'var(--gx-card-ink)', color: 'var(--gx-card-ink)' }}>{rated ? ovr : '—'}</span>
      <span className="rounded-full border-2 px-3 py-1 text-[13px] font-bold uppercase tracking-[0.06em]" style={{ borderColor: 'var(--gx-card-ink)', color: 'var(--gx-card-ink)' }}>{tier ?? 'Unrated'}</span>
    </span>
  )
}

/** ESPN status codes ("DAY_TO_DAY") as words; null means the feed has no status for the player. */
const statusText = (raw: string) => raw.replace(/_/g, '-')

function useFantasyHero(playerId: number) {
  const f = useFantasyPlayer(playerId)
  const status = f.player?.injury_status ?? null
  const badge = !f.hasSession || !status ? null : status === 'ACTIVE' ? { tone: 'good' as const, label: 'Active' } : { tone: 'warning' as const, label: 'Injured' }
  return { ...f, status, badge }
}

/** One plain-text line: "Fantasy: C · ACTIVE · drafted #12 · rank 176 · projection blend". */
function FantasyLine({ f }: { f: ReturnType<typeof useFantasyHero> }) {
  const { player, hasSession, sessionId, isLoading, status } = f
  const lead = <span className="font-medium text-ink-2">Fantasy:</span>
  if (!hasSession) return <p className="text-xs text-ink-3">{lead} no session open · <Link to="/fantasy#/setup" className="text-accent hover:underline">open the copilot</Link></p>
  if (isLoading) return <p className="text-xs text-ink-3">{lead} loading…</p>
  if (!player) return <p className="text-xs text-ink-3">{lead} not in the active snapshot</p>
  const positions = player.eligible_positions.length ? player.eligible_positions.join('/') : player.primary_position
  const parts = [
    positions ? `${positions}${player.eligibility_verified ? '' : ' (unverified)'}` : null,
    status ? statusText(status) : null,
    player.drafted_overall != null ? `drafted #${player.drafted_overall}` : 'undrafted',
    player.rank != null ? `rank ${Math.round(player.rank)}` : null,
    player.adp != null ? `ADP ${player.adp.toFixed(1)}` : null,
    `projection ${player.projection_source}`,
  ].filter(Boolean)
  return (
    <p className="text-xs text-ink-3 tnum" data-testid="hero-fantasy-line">
      {lead} {parts.join(' · ')} · <Link to={fantasyHref('draft', sessionId)} className="text-accent hover:underline">Open in fantasy →</Link>
    </p>
  )
}

/** Hero header: the player's card, identity, team colours as a low-alpha wash, fantasy status, and the page actions. */
export function ProfileHero({ profile, focusSeason, focusTimeline, playedSeasons, onFocusChange, cardStats }: Props) {
  const { bio, career, measurements } = profile
  const compare = useCompare()
  const fantasy = useFantasyHero(bio.player_id)
  const seasonHelpId = useId()
  const inCompare = compare.has(bio.player_id)
  const [note, setNote] = useState<string | null>(null)
  const [justAdded, setJustAdded] = useState(false)
  const age = ageFromBirthdate(bio.birthdate)
  const span = [seasonLabelFromYear(bio.from_year), seasonLabelFromYear(bio.to_year)].filter(Boolean)
  const seasonsPlayed = typeof career.seasons === 'number' ? career.seasons : null
  const stints = focusTimeline?.stints ?? []
  const team = stints[0]
  const colour = teamColour(team?.team_abbreviation)
  const height = measurements.roster.height_in
  const weight = measurements.roster.weight_lb
  const heightText = height == null ? null : `${Math.floor(height / 12)}′${Math.round(height % 12)}″`

  const toggleCompare = () => {
    if (inCompare) { compare.remove(bio.player_id); setNote(null); return }
    const ok = compare.add({ player_id: bio.player_id, full_name: bio.full_name, team_abbreviation: team?.team_abbreviation ?? null })
    setNote(ok ? null : `The comparison group is full (${MAX_COMPARE} players). Remove one first.`)
    if (ok) { setJustAdded(true); setTimeout(() => setJustAdded(false), 400) }
  }

  const hero = useHeroCard({ profile, season: focusSeason, team: team?.team_abbreviation ?? null, stats: cardStats, fantasyOvr: fantasy.player ? fantasy.player.ovr : undefined })

  return (
    <header className="relative -mx-4 mb-5 overflow-hidden border-b border-line sm:-mx-6" style={{ ['--team' as string]: colour } as CSSProperties}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(100deg, var(--c-page) 30%, color-mix(in srgb, ${colour} 30%, var(--c-page)) 100%)` }} />
      <CourtLines />
      <div className="relative grid lg:grid-cols-[minmax(0,1fr)_minmax(300px,40%)]">
        <div className="relative z-10 flex min-w-0 flex-col gap-3 px-4 pb-6 pt-5 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="display-x text-[44px] text-ink sm:text-[64px] xl:text-[72px]">{bio.full_name}</h1>
            {fantasy.badge && <Badge tone={fantasy.badge.tone}>{fantasy.badge.label}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <OvrBadge ovr={hero.card.ovr} help={hero.card.ratingHelp} />
            <div className="flex min-w-0 flex-col gap-1 text-[14px] text-ink-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {team && <span className="inline-flex items-center gap-1.5"><TeamMark abbreviation={team.team_abbreviation} teamId={team.team_id} size={20} /><span className="text-ink">{stints.map((t) => t.team_name ?? t.team_abbreviation).join(' → ')}</span>{stints.length > 1 && <span className="text-warning">traded during {focusSeason}</span>}</span>}
                {!team && <span>Did not play in {focusSeason}</span>}
                {bio.position && <span>{bio.position}</span>}
                {age !== null && <span className="tnum">Age {age}</span>}
                {heightText && <span className="tnum">{heightText}{weight != null ? ` · ${weight} lb` : ''}</span>}
                {!bio.is_active && <span>Retired</span>}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-3">
                <span>{draftText(bio)}</span>
                {bio.country && <span>{[bio.country, bio.school].filter(Boolean).join(' · ')}</span>}
                {span.length > 0 && <span className="tnum">{span.join('–')}{seasonsPlayed !== null ? ` · ${seasonsPlayed} season${seasonsPlayed === 1 ? '' : 's'}` : ''}</span>}
              </div>
            </div>
          </div>
          <FantasyLine f={fantasy} />
          {note && <span role="status" className="text-xs text-warning">{note}</span>}
          <div className="mt-1 flex flex-wrap items-end gap-3">
            {hero.toggle}
            <Button variant={inCompare ? 'default' : 'primary'} aria-pressed={inCompare} onClick={toggleCompare} className={`h-10 px-4 text-[15px] font-semibold${justAdded ? ' pop-in' : ''}`}>
              {inCompare ? 'Remove from compare' : 'Add to compare'}
            </Button>
            <LinkButton to={`/shooting?player=${bio.player_id}&season=${focusSeason}`}>Shots</LinkButton>
            <LinkButton to={`/matchups?player=${bio.player_id}&season=${focusSeason}`}>Matchups</LinkButton>
            <div className="flex flex-col gap-1">
              <Select label="Profile season" value={focusSeason} onChange={(e) => onFocusChange(e.target.value)} aria-describedby={seasonHelpId} className="w-36">
                {playedSeasons.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </div>
          </div>
          <p id={seasonHelpId} className="text-meta text-ink-3">NBA research season (toolbar) sets the league context; this picks the season the profile reads</p>
        </div>
        <div className="relative min-h-[260px] [mask-image:linear-gradient(90deg,transparent,#000_22%)] lg:min-h-[340px]">
          <div className="absolute inset-0">
            <PlayerCard {...hero.card} size="hero" />
          </div>
        </div>
      </div>
    </header>
  )
}

/** Faint half-court lines behind the banner (decorative texture). */
function CourtLines() {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 h-full w-[60%] opacity-[0.12]" viewBox="0 0 600 340" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="var(--c-ink)" strokeWidth="3">
      <circle cx="600" cy="170" r="90" />
      <path d="M600 20 H420 A150 150 0 0 0 420 320 H600" />
      <rect x="470" y="110" width="130" height="120" />
      <path d="M600 0 V340" />
    </svg>
  )
}
