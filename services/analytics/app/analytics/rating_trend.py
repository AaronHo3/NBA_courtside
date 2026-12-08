"""NBA OVR trend: the NBA OVR rule rebuilt for every game date of a season from stored game logs.

A trend estimate, not the NBA OVR shown on cards. Game logs carry no net rating, so the Balanced
lens's net-rating component is replaced by plus/minus per minute (summed plus/minus ÷ summed
minutes), same weight and direction. Everything else is the NBA OVR rule (``rating.py``): per-game
counting stats, TS% from summed makes and attempts (a fraction), eligibility at 10 games and 100
minutes as of the date, percentile per component, weighted composite, linear 40–99, ties share the
higher OVR. A point exists on each date with at least one game; OVR on date d uses only games played
on or before d.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime

import pandas as pd

from app.analytics import rating
from app.analytics.composite import ComponentSpec, _normalise
from app.analytics.metrics import TS_FTA_WEIGHT
from app.data.db import Database
from app.data.repositories.rankings import LENS_INDEX

STAND_IN = "pm_per_min"
LABEL = "Trend OVR — uses plus/minus in place of net rating"

TREND_COMPONENTS: tuple[ComponentSpec, ...] = tuple(
    ComponentSpec(STAND_IN, c.weight, c.higher_is_better) if c.metric == "net_rating" else c
    for c in LENS_INDEX[rating.LENS].components
)

_SUMMED = ("min", "pts", "ast", "reb", "stl", "blk", "tov", "fga", "fta", "plus_minus")
_PER_GAME = ("pts", "ast", "reb", "stl", "blk", "tov")


@dataclass(frozen=True)
class TrendPoint:
    date: date
    ovr: int


@dataclass(frozen=True)
class PlayerTrend:
    player_id: int
    name: str
    team: str | None
    positions: tuple[str, ...]
    points: tuple[TrendPoint, ...]


def positions_of(raw: str | None) -> tuple[str, ...]:
    """NBA listed position split into its groups: ``"G-F"`` → ``("G", "F")``."""
    if not raw or not isinstance(raw, str):
        return ()
    return tuple(p for p in raw.split("-") if p)


def _cumulative(logs: pd.DataFrame) -> pd.DataFrame:
    """One row per player-game with running totals and games played up to and including that game."""
    ordered = logs.assign(game_date=pd.to_datetime(logs["game_date"]).dt.date).sort_values(
        ["player_id", "game_date"], kind="stable"
    )
    sums = ordered.groupby("player_id")[list(_SUMMED)].cumsum()
    out = ordered[["player_id", "game_date", "team_abbreviation"]].join(sums)
    out["gp"] = ordered.groupby("player_id").cumcount() + 1
    return out


def _as_of(cum: pd.DataFrame, d: date) -> pd.DataFrame:
    """Each player's totals over games played on or before ``d``."""
    return cum[cum["game_date"] <= d].groupby("player_id", sort=True).last()


def _metrics(totals: pd.DataFrame) -> pd.DataFrame:
    out = pd.DataFrame(index=totals.index)
    gp = totals["gp"].astype(float)
    for col in _PER_GAME:
        out[col] = totals[col].astype(float) / gp
    shots = 2.0 * (totals["fga"].astype(float) + TS_FTA_WEIGHT * totals["fta"].astype(float))
    out["ts_pct"] = (totals["pts"].astype(float) / shots).where(shots > 0)
    mins = totals["min"].astype(float)
    out[STAND_IN] = (totals["plus_minus"].astype(float) / mins).where(mins > 0)
    return out


def composite_scores(metrics: pd.DataFrame, components: tuple[ComponentSpec, ...]) -> pd.Series:
    """Vectorised ``compute_composite(..., "percentile")`` scores for the rows with every component.

    Same cohort, normalisation and weights as the shared composite, without the per-row
    contribution breakdown the trend does not need (that breakdown dominates its cost).
    """
    frame = metrics[[c.metric for c in components]].apply(pd.to_numeric, errors="coerce")
    cohort = frame[frame.notna().all(axis=1)]
    total = sum(c.weight for c in components)
    score = pd.Series(0.0, index=cohort.index)
    for c in components:
        score = score + (c.weight / total) * _normalise(
            cohort[c.metric], "percentile", c.higher_is_better
        ).astype(float)
    return score


def _ovr_on(totals: pd.DataFrame, components: tuple[ComponentSpec, ...]) -> dict[int, int]:
    eligible = totals[(totals["gp"] >= rating.MIN_GP) & (totals["min"] >= rating.MIN_MINUTES)]
    if eligible.empty:
        return {}
    scores = composite_scores(_metrics(eligible), components)
    n = len(scores)
    if n == 0:
        return {}
    positions = scores.rank(ascending=False, method="min").astype(int) - 1
    return {int(pid): rating._ovr_for_position(int(i), n) for pid, i in positions.items()}


def trend_from_logs(
    logs: pd.DataFrame,
    context: pd.DataFrame,
    components: tuple[ComponentSpec, ...] = TREND_COMPONENTS,
) -> tuple[list[date], list[PlayerTrend]]:
    """Pure: dates ascending and one ``PlayerTrend`` per player with at least one point."""
    if logs.empty:
        return [], []
    cum = _cumulative(logs)
    dates = sorted(cum["game_date"].unique())
    points: dict[int, list[TrendPoint]] = {}
    for d in dates:
        for pid, ovr in _ovr_on(_as_of(cum, d), components).items():
            points.setdefault(pid, []).append(TrendPoint(d, ovr))
    teams = cum.groupby("player_id")["team_abbreviation"].last()
    ctx = context.drop_duplicates("player_id").set_index("player_id")
    trends = []
    for pid in sorted(points):
        name = str(ctx.at[pid, "full_name"]) if pid in ctx.index else str(pid)
        raw_pos = ctx.at[pid, "position"] if pid in ctx.index else None
        team = teams.get(pid)
        trends.append(
            PlayerTrend(
                player_id=pid,
                name=name,
                team=str(team) if isinstance(team, str) else None,
                positions=positions_of(raw_pos),
                points=tuple(points[pid]),
            )
        )
    return dates, trends


def trend_seasons(db: Database) -> list[str]:
    """Seasons with regular-season game logs, newest first."""
    if "player_game_logs" not in db.available_families():
        return []
    df = db.query(
        "SELECT DISTINCT season FROM player_game_logs WHERE season_type = ? ORDER BY season DESC",
        [rating.SEASON_TYPE],
    )
    return [str(s) for s in df["season"]]


def nba_trend(db: Database, season: str) -> tuple[list[date], list[PlayerTrend]]:
    if "player_game_logs" not in db.available_families():
        return [], []
    logs = db.query(
        "SELECT * FROM player_game_logs WHERE season = ? AND season_type = ?",
        [season, rating.SEASON_TYPE],
    )
    context = (
        db.query("SELECT player_id, full_name, position FROM players")
        if "players" in db.available_families()
        else pd.DataFrame(columns=["player_id", "full_name", "position"])
    )
    return trend_from_logs(logs, context)


_CACHE: dict[tuple[str, datetime | None, str], tuple[list[date], list[PlayerTrend]]] = {}


def cached_nba_trend(
    db: Database, namespace: str, generated_at: datetime | None, season: str
) -> tuple[list[date], list[PlayerTrend]]:
    key = (namespace, generated_at, season)
    if key not in _CACHE:
        # A refresh bumps generated_at: drop this namespace's older data versions so the cache can't grow.
        for stale in [k for k in _CACHE if k[0] == namespace and k[1] != generated_at]:
            del _CACHE[stale]
        _CACHE[key] = nba_trend(db, season)
    return _CACHE[key]
