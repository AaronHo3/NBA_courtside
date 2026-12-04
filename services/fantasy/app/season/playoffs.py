"""Games per NBA team in a range of matchup periods, for the playoff (or any) schedule planner (DEC-38).

A fantasy playoff week is won by volume as much as quality: a player with four games that week
counts more often than one with two. ESPN's playoff weeks follow the regular season
(``matchup_period_count`` + 1 through the last period). Pure: no I/O.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import pandas as pd

from app.season.weeks import MAX_PERIOD, games_in_window, period_window


@dataclass(frozen=True)
class PeriodSpan:
    period: int
    start: str
    end: str


def playoff_periods(matchup_period_count: int, last_period: int = MAX_PERIOD) -> tuple[int, ...]:
    first = matchup_period_count + 1
    return tuple(range(first, last_period + 1)) if first <= last_period else ()


def spans(season: str, periods: Sequence[int]) -> tuple[PeriodSpan, ...]:
    out = []
    for p in periods:
        start, end = period_window(season, p)
        out.append(PeriodSpan(p, start.isoformat(), end.isoformat()))
    return tuple(out)


def team_games(schedule: pd.DataFrame | None, season: str, periods: Sequence[int]) -> dict[str, list[int]]:
    """Team tricode -> games in each period (same order as ``periods``); empty without a schedule."""
    if schedule is None or schedule.empty or not periods:
        return {}
    per = [games_in_window(schedule, *period_window(season, p)) for p in periods]
    teams = sorted({t for counts in per for t in counts})
    return {t: [counts.get(t, 0) for counts in per] for t in teams}
