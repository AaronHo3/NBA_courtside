"""NBA OVR: the Balanced lens percentile for the current regular season, mapped to 40–99.

A user-defined index, not an official rating. Players under the lens minimums (10 games,
100 minutes) or missing a lens component are unrated rather than given a floor value.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from app.data.db import Database
from app.data.repositories.common import one_row_player_season
from app.data.repositories.rankings import LENS_INDEX, rank

SEASON_TYPE = "Regular Season"
LENS = "balanced"
MIN_GP = 10
MIN_MINUTES = 100.0
OVR_FLOOR = 40
OVR_CEILING = 99
NOT_ENOUGH_GAMES = "not enough games"
MISSING_COMPONENTS = "missing components"
METHOD = (
    "Percentile of the Balanced lens score among players with at least 10 games and 100 minutes "
    "this regular season, mapped linearly to 40–99. A user-defined index, not an official rating."
)

# Mirrors frontend/src/components/game/tiers.ts; keep the two in step.
TIER_FLOORS: tuple[tuple[int, str], ...] = (
    (95, "Pink Diamond"),
    (90, "Diamond"),
    (85, "Amethyst"),
    (80, "Ruby"),
    (75, "Sapphire"),
    (70, "Emerald"),
    (60, "Gold"),
    (50, "Silver"),
)
BOTTOM_TIER = "Bronze"


@dataclass(frozen=True)
class NbaRating:
    player_id: int
    ovr: int | None
    tier: str | None
    reason: str | None


def tier_for(ovr: int | None) -> str | None:
    if ovr is None:
        return None
    for floor, name in TIER_FLOORS:
        if ovr >= floor:
            return name
    return BOTTOM_TIER


def current_regular_season(db: Database) -> str | None:
    if "player_season" not in db.available_families():
        return None
    season = db.scalar("SELECT max(season) FROM player_season WHERE season_type = ?", [SEASON_TYPE])
    return str(season) if season is not None else None


def _ovr_for_position(i: int, n: int) -> int:
    if n == 1:
        return OVR_CEILING
    span = OVR_CEILING - OVR_FLOOR
    return round(OVR_FLOOR + span * (n - 1 - i) / (n - 1))


def nba_ratings(db: Database, season: str) -> list[NbaRating]:
    df, _ = rank(
        db,
        season,
        SEASON_TYPE,
        list(LENS_INDEX[LENS].components),
        mode="rate",
        normalization="percentile",
        min_gp=MIN_GP,
        min_minutes=MIN_MINUTES,
    )
    rated: dict[int, int] = {}
    in_population: set[int] = set()
    if not df.empty:
        in_population = {int(p) for p in df["player_id"]}
        eligible = df[df["eligible"].fillna(False).astype(bool)]
        n = len(eligible)
        # Ties share the higher OVR: position = (min-rank among eligible) - 1.
        positions = eligible["score"].rank(ascending=False, method="min").astype(int) - 1
        for pid, pos in zip(eligible["player_id"], positions, strict=True):
            rated[int(pid)] = _ovr_for_position(int(pos), n)
    everyone = one_row_player_season(db, season, SEASON_TYPE)["player_id"].astype(int)
    out: list[NbaRating] = []
    for pid in sorted(set(everyone)):
        if pid in rated:
            ovr = rated[pid]
            out.append(NbaRating(pid, ovr, tier_for(ovr), None))
        else:
            reason = MISSING_COMPONENTS if pid in in_population else NOT_ENOUGH_GAMES
            out.append(NbaRating(pid, None, None, reason))
    return out


_CACHE: dict[tuple[str, datetime | None, str], list[NbaRating]] = {}


def cached_nba_ratings(
    db: Database, namespace: str, generated_at: datetime | None, season: str | None = None
) -> tuple[str | None, list[NbaRating]]:
    """Ratings for `season` (default: the current regular season), cached per data version."""
    season = season or current_regular_season(db)
    if season is None:
        return None, []
    key = (namespace, generated_at, season)
    if key not in _CACHE:
        # A refresh bumps generated_at: drop this namespace's older data versions so the cache can't grow.
        for stale in [k for k in _CACHE if k[0] == namespace and k[1] != generated_at]:
            del _CACHE[stale]
        _CACHE[key] = nba_ratings(db, season)
    return season, _CACHE[key]
