"""Synthetic game logs for the demo snapshot: deterministic, in memory, never the real stored logs."""

from __future__ import annotations

from datetime import date

from app.demo.game_logs import DEMO_NBA_ID_BASE, generate_demo_game_logs, link_demo_ids
from app.demo.generate import generate_demo_snapshot

START, END = date(2026, 10, 21), date(2026, 11, 20)


def test_demo_logs_shape():
    snap = generate_demo_snapshot(n_players=60, seed=7)
    logs = generate_demo_game_logs(snap, START, END, seed=7)
    cols = {
        "nba_id",
        "game_date",
        "min",
        "pts",
        "reb",
        "ast",
        "stl",
        "blk",
        "fg3m",
        "fg3a",
        "fgm",
        "fga",
        "ftm",
        "fta",
        "tov",
    }
    assert cols <= set(logs.columns)
    assert len(logs) > 0
    assert logs["game_date"].min() >= START and logs["game_date"].max() <= END
    assert (logs["min"] > 0).all()
    assert (
        (logs["fgm"] <= logs["fga"]).all()
        and (logs["ftm"] <= logs["fta"]).all()
        and (logs["fg3m"] <= logs["fg3a"]).all()
    )
    assert not logs.duplicated(["nba_id", "game_date"]).any()
    assert logs["nba_id"].min() >= DEMO_NBA_ID_BASE


def test_demo_logs_are_deterministic():
    snap = generate_demo_snapshot(n_players=30, seed=7)
    a = generate_demo_game_logs(snap, START, END, seed=7)
    b = generate_demo_game_logs(snap, START, END, seed=7)
    assert a.equals(b)


def test_link_demo_ids_matches_the_logs():
    snap = generate_demo_snapshot(n_players=30, seed=7)
    linked = link_demo_ids(snap)
    logs = generate_demo_game_logs(snap, START, END, seed=7)
    assert set(logs["nba_id"]) <= {p.nba_id for p in linked.players}
    assert [p.player_id for p in linked.players] == [p.player_id for p in snap.players]


def test_end_before_start_is_empty():
    snap = generate_demo_snapshot(n_players=10, seed=7)
    assert generate_demo_game_logs(snap, END, START).empty
