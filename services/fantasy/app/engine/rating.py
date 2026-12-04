"""Fantasy OVR (40-99) and tier from per-game value: percentile rank within the draftable pool and the rest."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.stats import rankdata

from app.engine import layer_a
from app.league.config import LeagueConfig
from app.projections.snapshot import Snapshot

TIERS: tuple[tuple[int, str], ...] = (
    (95, "Pink Diamond"),
    (90, "Diamond"),
    (85, "Amethyst"),
    (80, "Ruby"),
    (75, "Sapphire"),
    (70, "Emerald"),
    (60, "Gold"),
    (50, "Silver"),
    (0, "Bronze"),
)
POOL_RANGE = (60, 99)
REST_RANGE = (40, 59)


@dataclass(frozen=True)
class Rating:
    ovr: int
    tier: str


def tier_for(ovr: int) -> str:
    for floor, name in TIERS:
        if ovr >= floor:
            return name
    return TIERS[-1][1]


def _scale(values: np.ndarray, lo: int, hi: int) -> np.ndarray:
    n = len(values)
    if n == 0:
        return np.zeros(0, dtype=int)
    if n == 1:
        return np.array([hi], dtype=int)
    rank = rankdata(values, method="average") - 1.0
    return np.rint(lo + (hi - lo) * rank / (n - 1)).astype(int)


def ovr_from_values(values: np.ndarray, pool_mask: np.ndarray) -> np.ndarray:
    values = np.asarray(values, dtype=float)
    mask = np.asarray(pool_mask, dtype=bool)
    out = np.zeros(len(values), dtype=int)
    out[mask] = _scale(values[mask], *POOL_RANGE)
    out[~mask] = _scale(values[~mask], *REST_RANGE)
    return out


_RATING_CACHE: dict[tuple[str, int, int], dict[str, Rating]] = {}


def ratings(snap: Snapshot, league: LeagueConfig) -> dict[str, Rating]:
    key = (snap.snapshot_id, league.n_managers, league.roster_size)
    hit = _RATING_CACHE.get(key)
    if hit is not None:
        return hit
    std = layer_a.standardized(snap, league)
    ovr = ovr_from_values(std.z_per_game.sum(axis=1), std.pool_mask)
    res = {p.player_id: Rating(int(o), tier_for(int(o))) for p, o in zip(snap.players, ovr, strict=True)}
    if len(_RATING_CACHE) > 16:
        _RATING_CACHE.clear()
    _RATING_CACHE[key] = res
    return res
