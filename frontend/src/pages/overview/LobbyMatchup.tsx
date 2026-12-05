import { Scoreboard } from '@/components/game/Scoreboard'
import { Disclosure } from '@/components/ui/Disclosure'
import type { BriefResponse, SeasonOverview } from '@/fantasy/api/types'
import { scoreboardForToday } from '@/lib/fantasyBridge'
import { managerName } from './format'
import { MatchupSummary } from './MatchupSummary'

interface MatchupProps {
  ov: SeasonOverview
  userId: string | null
  names: Record<string, string>
}

/** The matchup summary, or why there is none (bye week, nothing scheduled, odds not simulated yet). */
function MatchupBlock({ ov, userId, names }: MatchupProps) {
  const m = ov.user_matchup
  if (m?.odds && userId) return <MatchupSummary odds={m.odds} me={userId} categories={ov.league_categories} names={names} />
  const me = userId ? `${managerName(names, userId)} (you)` : 'You'
  const why = !m ? `No matchup is scheduled for you in week ${ov.current_period}.` : !m.away_manager_id ? `${me} · bye week: no opponent this period, so there are no odds to show.` : 'Odds for this matchup have not been simulated yet; sync the league to refresh them.'
  return <p data-testid="matchup-none" className="text-sm text-ink-2">{why}</p>
}

/**
 * The lobby's matchup: today's board as a jumbotron (live score, or the projection before the week has
 * stats), with the simulated odds folded underneath. Without a brief (loading or failed) it is the summary.
 */
export function LobbyMatchup({ ov, brief, userId, names }: MatchupProps & { brief: BriefResponse | undefined }) {
  const matchup = brief && ov.user_matchup?.period === brief.period ? ov.user_matchup : null
  const myName = userId ? managerName(names, userId) : 'You'
  const board = brief ? scoreboardForToday(brief, myName, matchup, (id) => managerName(names, id), userId ?? '', ov.league_categories) : null
  if (!board) return <MatchupBlock ov={ov} userId={userId} names={names} />
  const odds = ov.user_matchup?.odds
  return (
    <div className="flex flex-col gap-3">
      <Scoreboard variant="jumbotron" {...board} />
      {odds && userId && (
        <Disclosure summary="Simulated odds and chance per category" testId="matchup-odds">
          <MatchupSummary odds={odds} me={userId} categories={ov.league_categories} names={names} />
        </Disclosure>
      )}
    </div>
  )
}
