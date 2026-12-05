import type { BoardRow, ScoreboardProps } from '../../components/game/Scoreboard'
import type { BriefResponse, CategoryDef, MatchupOddsView, MatchupPairView, WeekResultView, WeekSideView } from '../api/types'
import { categoryLabel, fmtCategoryValue, fmtNum, fmtPct } from './format'

const CLOSE_BAND = 0.1

type Leader = BoardRow['leader']

function resultLeader(result: string | null | undefined): Leader {
  if (result === 'WIN') return 'left'
  if (result === 'LOSS') return 'right'
  if (result === 'TIE') return 'tie'
  return null
}

/** Real stats only: some value present AND at least one category decided on the user's side (a zeroed pre-game payload has neither). */
function hasStats(result: WeekResultView | null, userSide: WeekSideView | null): result is WeekResultView {
  if (!result) return false
  const sides = [result.home, result.away].filter((s): s is WeekSideView => !!s)
  const anyValue = sides.some((s) => Object.values(s.values).some((v) => v !== null && v !== undefined))
  const anyResult = !!userSide && Object.values(userSide.results).some((r) => r !== null && r !== undefined)
  return anyValue && anyResult
}

/** cats_won can carry tie credit (3.5): keep whole numbers whole, show halves with one decimal. */
function catsWon(side: WeekSideView | null): number {
  return Math.round((side?.cats_won ?? 0) * 10) / 10
}

function projectedFooter(odds: MatchupOddsView, userIsHome: boolean): string {
  const [pWin, pOpp] = userIsHome ? [odds.p_win_a, odds.p_win_b] : [odds.p_win_b, odds.p_win_a]
  const [mine, theirs] = userIsHome ? [odds.expected_a, odds.expected_b] : [odds.expected_b, odds.expected_a]
  const toWin = pWin >= 0.5
  return `projected: ${fmtPct(toWin ? pWin : pOpp)} to ${toWin ? 'win' : 'lose'}, ${fmtNum(mine, 1)}–${fmtNum(theirs, 1)}`
}

function actualRows(mine: WeekSideView | null, theirs: WeekSideView | null, categories: CategoryDef[]): BoardRow[] {
  return categories.map((c) => ({
    key: c.key,
    label: categoryLabel(c.key, categories),
    left: fmtCategoryValue(c.key, mine?.values[c.key]),
    right: fmtCategoryValue(c.key, theirs?.values[c.key]),
    leader: resultLeader(mine?.results[c.key]),
  }))
}

function projectedRows(odds: MatchupOddsView, userIsHome: boolean, categories: CategoryDef[]): BoardRow[] {
  return categories.flatMap((c) => {
    const pHome = odds.cat_p_a[c.key]
    if (pHome === undefined) return []
    const p = userIsHome ? pHome : 1 - pHome
    return [
      {
        key: c.key,
        label: categoryLabel(c.key, categories),
        left: fmtPct(p),
        right: fmtPct(1 - p),
        leader: p > 0.5 ? 'left' : p < 0.5 ? 'right' : 'tie',
        close: Math.abs(p - 0.5) < CLOSE_BAND,
      } satisfies BoardRow,
    ]
  })
}

/** The two sides of a result, picked by manager id (never by home/away order). */
function sidesFor(result: WeekResultView | null, leftId: string, rightId: string | null): [WeekSideView | null, WeekSideView | null] {
  if (!result) return [null, null]
  const sides = [result.home, result.away].filter((s): s is WeekSideView => !!s)
  const byId = (id: string | null) => (id === null ? null : sides.find((s) => s.manager_id === id) ?? null)
  return [byId(leftId), byId(rightId)]
}

/** Scoreboard props for one matchup; the user's side is always left (home stays left if the user is in neither). */
export function scoreboardFromMatchup(
  pair: MatchupPairView,
  result: WeekResultView | null,
  names: (id: string) => string,
  userId: string,
  categories: CategoryDef[],
): ScoreboardProps {
  const center = `WEEK ${pair.period}`
  const { away_manager_id: awayId } = pair
  const userIsAway = awayId !== null && awayId === userId
  const userIsHome = !userIsAway
  const highlight = pair.home_manager_id === userId || userIsAway ? 'left' : null

  const leftId = userIsAway ? (awayId as string) : pair.home_manager_id
  const rightId = userIsAway ? pair.home_manager_id : awayId
  // A bye: no opponent, so no score, no projection and no footer, in any week.
  if (rightId === null) {
    return { left: { label: names(leftId), score: null }, right: null, center, centerSub: 'bye week', highlight }
  }
  const odds = pair.odds
  const footer = odds ? projectedFooter(odds, userIsHome) : undefined

  const [mine, theirs] = sidesFor(result, leftId, rightId)
  if (hasStats(result, mine)) {
    return {
      left: { label: names(leftId), score: catsWon(mine) },
      right: { label: names(rightId), score: catsWon(theirs) },
      center,
      rows: actualRows(mine, theirs, categories),
      footer,
      highlight,
    }
  }

  const [mineExpected, theirsExpected] = odds ? (userIsHome ? [odds.expected_a, odds.expected_b] : [odds.expected_b, odds.expected_a]) : [null, null]
  return {
    left: { label: names(leftId), score: fmtNum(mineExpected, 1) },
    right: { label: names(rightId), score: fmtNum(theirsExpected, 1) },
    center,
    centerSub: 'projected',
    rows: odds ? projectedRows(odds, userIsHome, categories) : undefined,
    footer,
    highlight,
  }
}

/** Scoreboard props for the daily brief: score is the count of categories each side currently leads. */
export function scoreboardFromBrief(brief: BriefResponse, myName: string): ScoreboardProps {
  const leads = (who: 'me' | 'them') => brief.categories.filter((c) => c.leader === who).length
  return {
    left: { label: myName, score: leads('me') },
    right: brief.opponent === null ? null : { label: brief.opponent, score: leads('them') },
    center: `WEEK ${brief.period}`,
    rows: brief.categories.map((c) => ({
      key: c.key,
      label: c.label,
      left: fmtCategoryValue(c.key, c.mine),
      right: fmtCategoryValue(c.key, c.theirs),
      leader: c.leader === 'me' ? 'left' : c.leader === 'them' ? 'right' : 'tie',
      close: c.close,
    })),
    highlight: 'left',
  }
}

/**
 * Today's board. With live category comparisons it is the brief's running score; before the week has
 * stats it is the matchup projection (labelled "projected"); with no matchup at all there is no board.
 */
export function scoreboardForToday(
  brief: BriefResponse,
  myName: string,
  matchup: MatchupPairView | null,
  names: (id: string) => string,
  userId: string,
  categories: CategoryDef[],
): ScoreboardProps | null {
  if (brief.categories.length > 0) {
    const board = scoreboardFromBrief(brief, myName)
    // The live score keeps the simulated odds underneath, as the matchup view does.
    return matchup?.odds ? { ...board, footer: projectedFooter(matchup.odds, matchup.home_manager_id === userId) } : board
  }
  if (!matchup) return null
  return scoreboardFromMatchup(matchup, null, names, userId, categories)
}
