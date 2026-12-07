"""Synthetic game logs for the demo snapshot.

Deterministic and in memory: the demo session never reads the real stored logs (demo and real data
never mix). Demo players have no NBA id, so ``link_demo_ids`` gives them internal ids in a range no
real player uses, matching the ``nba_id`` column the generator writes. The linked snapshot is only
used inside computations; it is never shown.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import date, timedelta

import numpy as np
import pandas as pd

from app.engine.categories import PRIM_IDX
from app.projections.snapshot import Snapshot

DEMO_NBA_ID_BASE = 900_000_000
PLAY_PROB = 0.9
_COUNTS = ("PTS", "REB", "AST", "STL", "BLK", "TOV")
_SHOTS = (("FGM", "FGA"), ("FTM", "FTA"), ("FG3M", "FG3A"))


def demo_nba_id(index: int) -> int:
    return DEMO_NBA_ID_BASE + index


def link_demo_ids(snap: Snapshot) -> Snapshot:
    """The snapshot with each player's ``nba_id`` set to his demo id (order and ids unchanged)."""
    players = tuple(replace(p, nba_id=demo_nba_id(i)) for i, p in enumerate(snap.players))
    return replace(snap, players=players)


def _team_plays(team_index: int, day: int) -> bool:
    """About 3.5 games a week per team, staggered across teams."""
    return (day + team_index) % 2 == 0


def generate_demo_game_logs(snap: Snapshot, start: date, end: date, seed: int = 7) -> pd.DataFrame:
    """One row per player-game from ``start`` to ``end`` inclusive, drawn around each projection."""
    cols = ["nba_id", "game_date", "min", *(k.lower() for k in _COUNTS)]
    cols += [c.lower() for pair in _SHOTS for c in pair]
    if end < start:
        return pd.DataFrame(columns=cols)
    rng = np.random.default_rng(seed)
    teams = {t: i for i, t in enumerate(sorted({p.team or "" for p in snap.players}))}
    pg = snap.per_game
    rows = []
    for day in range((end - start).days + 1):
        d = start + timedelta(days=day)
        for i, p in enumerate(snap.players):
            if not _team_plays(teams[p.team or ""], day) or rng.random() > PLAY_PROB:
                continue
            proj_min = float(pg[i, PRIM_IDX["MIN"]])
            if proj_min <= 0:
                continue
            mins = float(np.clip(rng.normal(proj_min, 4.0), 4.0, 44.0))
            scale = mins / proj_min
            row = {"nba_id": demo_nba_id(i), "game_date": d, "min": round(mins, 1)}
            for k in _COUNTS:
                row[k.lower()] = float(rng.poisson(max(pg[i, PRIM_IDX[k]], 0.0) * scale))
            for made, att in _SHOTS:
                a = int(rng.poisson(max(pg[i, PRIM_IDX[att]], 0.0) * scale))
                proj_att = float(pg[i, PRIM_IDX[att]])
                pct = float(pg[i, PRIM_IDX[made]]) / proj_att if proj_att > 0 else 0.0
                row[att.lower()] = float(a)
                row[made.lower()] = float(rng.binomial(a, min(max(pct, 0.0), 1.0)))
            rows.append(row)
    return pd.DataFrame(rows, columns=cols)
