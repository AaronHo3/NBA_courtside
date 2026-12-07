"""Fantasy OVR trend: the in-season Fantasy OVR rebuilt for each game date from stored game logs.

Pure functions, no I/O. The first point is the preseason rating (the raw session snapshot, no
overrides, dated the day before the first game), so its change to the latest point equals the card's
"since preseason" line. Each later point runs the same pipeline as ``service.in_season`` (minutes
overrides and the minutes blend, then the per-minute rate blend when enabled) on the logs cut at that
date, then rates as ``engine.rating.ratings`` does. History follows today's settings and overrides.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, timedelta

import pandas as pd

from app.engine import layer_a
from app.engine.rating import ovr_from_values
from app.league.config import LeagueConfig
from app.projections.snapshot import Snapshot
from app.season.minutes import MinutesBlendConfig, adjust_minutes
from app.season.rates import DEFAULT_RATES, blend_rates

FANTASY_POSITIONS: tuple[str, ...] = ("PG", "SG", "SF", "PF", "C")


@dataclass(frozen=True)
class FantasyTrend:
    player_id: str
    name: str
    team: str | None
    positions: tuple[str, ...]
    points: tuple[tuple[date, int], ...]


def _ovrs(snap: Snapshot, league: LeagueConfig) -> list[int]:
    std = layer_a.standardized(snap, league)
    return [int(o) for o in ovr_from_values(std.z_per_game.sum(axis=1), std.pool_mask)]


def _as_of(snap: Snapshot, logs: pd.DataFrame, overrides: Mapping[str, float], blend: bool) -> Snapshot:
    adjusted, _ = adjust_minutes(snap, logs, overrides, MinutesBlendConfig(), blend=blend)
    if blend:
        adjusted, _ = blend_rates(snap, adjusted, logs, DEFAULT_RATES)
    return adjusted


def _positions(eligible: frozenset[str]) -> tuple[str, ...]:
    return tuple(p for p in FANTASY_POSITIONS if p in eligible)


def fantasy_trend(
    snap: Snapshot,
    league: LeagueConfig,
    logs: pd.DataFrame | None,
    overrides: Mapping[str, float],
    blend: bool,
) -> tuple[list[date], list[FantasyTrend]]:
    """Dates ascending (preseason, then each game date) and one series per snapshot player."""
    if logs is None or logs.empty:
        return [], []
    dated = logs.assign(game_date=pd.to_datetime(logs["game_date"]).dt.date)
    game_dates = sorted(dated["game_date"].unique())
    dates = [game_dates[0] - timedelta(days=1), *game_dates]
    columns = [_ovrs(snap, league)]
    for d in game_dates:
        columns.append(_ovrs(_as_of(snap, dated[dated["game_date"] <= d], overrides, blend), league))
    trends = [
        FantasyTrend(
            player_id=p.player_id,
            name=p.name,
            team=p.team,
            positions=_positions(p.eligible_positions),
            points=tuple((d, col[i]) for d, col in zip(dates, columns, strict=True)),
        )
        for i, p in enumerate(snap.players)
    ]
    return dates, trends


_CACHE: dict[tuple, tuple[list[date], list[FantasyTrend]]] = {}
_CACHE_SIZE = 8


def cached_fantasy_trend(
    snap: Snapshot,
    league: LeagueConfig,
    logs: pd.DataFrame | None,
    logs_key: str | None,
    overrides: Mapping[str, float],
    blend: bool,
) -> tuple[list[date], list[FantasyTrend]]:
    """``fantasy_trend`` cached on every input that changes the values; ``logs_key`` identifies the
    stored logs (their ``fetched_at``)."""
    key = (
        snap.snapshot_id,
        logs_key,
        league.n_managers,
        league.roster_size,
        tuple(c.key for c in league.categories),
        tuple(sorted((k, float(v)) for k, v in overrides.items())),
        bool(blend),
    )
    hit = _CACHE.get(key)
    if hit is not None:
        return hit
    res = fantasy_trend(snap, league, logs, overrides, blend)
    if len(_CACHE) >= _CACHE_SIZE:
        _CACHE.pop(next(iter(_CACHE)))
    _CACHE[key] = res
    return res
