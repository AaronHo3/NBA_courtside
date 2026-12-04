"""In-season per-minute rates: this season's production per minute blended into the projected rates."""

from __future__ import annotations

from dataclasses import replace

import numpy as np
import pandas as pd
import pytest

from app.demo.generate import generate_demo_snapshot
from app.engine.categories import PRIM_IDX
from app.season.minutes import adjust_minutes
from app.season.rates import RATE_STATS, RatesBlendConfig, blend_rates, season_rates

LOG_COLS = ("pts", "reb", "ast", "stl", "blk", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "tov")


@pytest.fixture(scope="module")
def snap():
    base = generate_demo_snapshot(n_players=20)
    players = tuple(replace(p, nba_id=i + 1) for i, p in enumerate(base.players))
    return replace(base, players=players)


def game(nba_id: int, day: str, minutes: float, **stats: float) -> dict:
    row = {"nba_id": nba_id, "name": f"P{nba_id}", "team": "OKC", "game_id": f"g{nba_id}{day}", "game_date": day}
    row.update({c: 0.0 for c in LOG_COLS})
    row.update(stats)
    row["min"] = minutes
    return row


def test_season_rates_are_summed_stats_over_summed_minutes():
    frame = pd.DataFrame([game(1, "2026-10-21", 20, blk=2, pts=10), game(1, "2026-10-23", 30, blk=3, pts=20)])
    out = season_rates(frame)
    assert out.loc[1, "games"] == 2 and out.loc[1, "minutes"] == pytest.approx(50)
    assert out.loc[1, "BLK"] == pytest.approx(5 / 50) and out.loc[1, "PTS"] == pytest.approx(30 / 50)


def test_blend_moves_rates_toward_this_season_with_weight_n_over_n_plus_k(snap):
    pid = snap.players[0].player_id
    i = snap.index[pid]
    proj_min = float(snap.per_game[i, PRIM_IDX["MIN"]])
    rows = [game(1, f"2026-10-{20 + d}", proj_min, blk=3.0, pts=0.0) for d in range(8)]
    frame = pd.DataFrame(rows)
    minutes_snap, info = adjust_minutes(snap, frame, {})
    out, rates = blend_rates(snap, minutes_snap, frame, RatesBlendConfig(k_games=8.0, min_minutes=30.0))
    w = 8 / 16
    used = float(minutes_snap.per_game[i, PRIM_IDX["MIN"]])
    proj_blk_rate = snap.per_game[i, PRIM_IDX["BLK"]] / proj_min
    expected_blk = used * ((1 - w) * proj_blk_rate + w * (3.0 / proj_min))
    assert out.per_game[i, PRIM_IDX["BLK"]] == pytest.approx(expected_blk)
    proj_pts_rate = snap.per_game[i, PRIM_IDX["PTS"]] / proj_min
    assert out.per_game[i, PRIM_IDX["PTS"]] == pytest.approx(used * (1 - w) * proj_pts_rate)
    assert rates[pid].games == 8 and rates[pid].weight == pytest.approx(w)
    assert out.per_game[i, PRIM_IDX["MIN"]] == pytest.approx(used)  # minutes are the minutes blend's job
    assert out.per_game[i, PRIM_IDX["GP"]] == snap.per_game[i, PRIM_IDX["GP"]]
    assert out.snapshot_id != minutes_snap.snapshot_id
    assert info[pid].games == 8


def test_players_below_the_minutes_floor_keep_their_projected_rates(snap):
    frame = pd.DataFrame([game(2, "2026-10-21", 4, blk=4)])
    minutes_snap, _ = adjust_minutes(snap, frame, {})
    out, rates = blend_rates(snap, minutes_snap, frame, RatesBlendConfig(min_minutes=30.0))
    assert rates == {} and out is minutes_snap


def test_a_player_without_projected_minutes_takes_his_actual_rates(snap):
    pid = snap.players[3].player_id
    i = snap.index[pid]
    per_game = snap.per_game.copy()
    per_game[i, PRIM_IDX["MIN"]] = 0.0
    tiny = replace(snap, per_game=per_game, snapshot_id="tiny")
    frame = pd.DataFrame([game(4, f"2026-10-{20 + d}", 20, reb=8, fga=10, fgm=6) for d in range(4)])
    minutes_snap, _ = adjust_minutes(tiny, frame, {})
    out, rates = blend_rates(tiny, minutes_snap, frame)
    used = float(minutes_snap.per_game[i, PRIM_IDX["MIN"]])
    assert rates[pid].weight == 1.0
    assert out.per_game[i, PRIM_IDX["REB"]] == pytest.approx(used * 8 / 20)
    assert out.per_game[i, PRIM_IDX["FGM"]] / out.per_game[i, PRIM_IDX["FGA"]] == pytest.approx(0.6)


def test_inputs_are_not_mutated(snap):
    before = snap.per_game.copy()
    frame = pd.DataFrame([game(1, f"2026-10-{20 + d}", 30, blk=3) for d in range(5)])
    minutes_snap, _ = adjust_minutes(snap, frame, {})
    mbefore = minutes_snap.per_game.copy()
    blend_rates(snap, minutes_snap, frame)
    assert np.array_equal(snap.per_game, before) and np.array_equal(minutes_snap.per_game, mbefore)


def test_rate_stats_cover_every_counting_primitive():
    assert set(RATE_STATS) == {"PTS", "REB", "AST", "STL", "BLK", "FG3M", "FG3A", "FGM", "FGA", "FTM", "FTA", "TOV"}
