"""In-season per-minute rates for season screens: this season's production per minute blended into the
projection's rates, after the minutes blend (DEC-37).

The minutes blend (DEC-34) fixes role changes but keeps the projection's per-minute rates, so a player
whose game changed (a rookie blocking shots at twice his projected rate, a veteran shooting .350)
keeps his preseason value per minute all season. Here each counting primitive's per-minute rate moves
toward the player's whole-season rate with weight n/(n+k): at the default k=8 a player's own season
outweighs the projection from his ninth game. The whole season is used rather than the recent window,
so one hot week moves a rate by a game's worth, not a week's. FG%/FT% follow because makes and attempts
are blended separately and the ratio is always recomputed from them. Pure: inputs are never mutated.
"""

from __future__ import annotations

import hashlib
from collections.abc import Mapping
from dataclasses import dataclass, replace

import numpy as np
import pandas as pd

from app.engine.categories import PRIM_IDX
from app.projections.snapshot import Snapshot

RATE_STATS: tuple[str, ...] = ("PTS", "REB", "AST", "STL", "BLK", "FG3M", "FG3A", "FGM", "FGA", "FTM", "FTA", "TOV")
_COLS = {k: k.lower() for k in RATE_STATS}
_SD_CV = 0.35  # sd / mean used when a stat had no projected spread to scale (a projected zero)


@dataclass(frozen=True)
class RatesBlendConfig:
    k_games: float = 8.0  # games-equivalent weight on the projected rates: w = n / (n + k)
    min_minutes: float = 30.0  # season minutes needed before per-minute rates count at all
    min_projected: float = 1.0  # below this projected MIN the projection has no rates to blend


DEFAULT_RATES = RatesBlendConfig()


@dataclass(frozen=True)
class RateAdjustment:
    games: int
    minutes: float
    weight: float  # share of the rate taken from this season


def season_rates(logs: pd.DataFrame) -> pd.DataFrame:
    """Per nba_id: games, minutes and each RATE_STATS column as summed stat / summed minutes."""
    if logs is None or logs.empty:
        return pd.DataFrame(columns=["games", "minutes", *RATE_STATS]).rename_axis("nba_id")
    g = logs.groupby("nba_id")
    sums = g[["min", *_COLS.values()]].sum()
    out = pd.DataFrame(index=sums.index)
    out["games"] = g.size().astype(int)
    out["minutes"] = sums["min"].astype(float)
    safe = sums["min"].where(sums["min"] > 0)
    for key, col in _COLS.items():
        out[key] = (sums[col] / safe).fillna(0.0)
    return out


def _rates_id(base: str, adj: Mapping[str, RateAdjustment]) -> str:
    text = "|".join(f"{pid}={a.games}:{a.minutes:.1f}" for pid, a in sorted(adj.items()))
    return f"{base}+rate:{hashlib.sha1(text.encode()).hexdigest()[:10]}"


def blend_rates(
    base: Snapshot, minutes_adjusted: Snapshot, logs: pd.DataFrame | None, cfg: RatesBlendConfig | None = None
) -> tuple[Snapshot, dict[str, RateAdjustment]]:
    """``minutes_adjusted`` with each logged player's counting stats rebuilt as used minutes x blended rate.

    ``base`` supplies the projected rates (stat / projected minutes before any minutes change);
    ``minutes_adjusted`` supplies the minutes to multiply by. Players under ``min_minutes`` this season
    keep the minutes-adjusted line. Returns ``minutes_adjusted`` itself when nobody changes."""
    cfg = cfg or DEFAULT_RATES
    if logs is None or logs.empty:
        return minutes_adjusted, {}
    rates = season_rates(logs)
    per_game = minutes_adjusted.per_game.copy()
    per_game_sd = minutes_adjusted.per_game_sd.copy()
    cols = [PRIM_IDX[k] for k in RATE_STATS]
    info: dict[str, RateAdjustment] = {}
    for p in base.players:
        if p.nba_id is None or p.nba_id not in rates.index:
            continue
        row = rates.loc[p.nba_id]
        if float(row["minutes"]) < cfg.min_minutes:
            continue
        i = base.index[p.player_id]
        n = int(row["games"])
        proj_min = float(base.per_game[i, PRIM_IDX["MIN"]])
        used = float(minutes_adjusted.per_game[i, PRIM_IDX["MIN"]])
        actual = np.array([float(row[k]) for k in RATE_STATS])
        if proj_min >= cfg.min_projected:
            w = n / (n + cfg.k_games)
            proj = base.per_game[i, cols] / proj_min
        else:
            w, proj = 1.0, np.zeros(len(cols))
        new = used * ((1 - w) * proj + w * actual)
        old = minutes_adjusted.per_game[i, cols]
        ratio = np.divide(new, old, out=np.full(len(cols), np.nan), where=old > 0)
        per_game_sd[i, cols] = np.where(np.isfinite(ratio), per_game_sd[i, cols] * np.nan_to_num(ratio), new * _SD_CV)
        per_game[i, cols] = new
        info[p.player_id] = RateAdjustment(games=n, minutes=float(row["minutes"]), weight=w)
    if not info:
        return minutes_adjusted, {}
    out = replace(
        minutes_adjusted,
        snapshot_id=_rates_id(minutes_adjusted.snapshot_id, info),
        per_game=per_game,
        per_game_sd=per_game_sd,
    )
    return out, info
