import pandas as pd

from app.demo.generate import generate_demo_snapshot
from app.season.live_status import status_overlay


def test_status_overlay_marks_players_without_a_team():
    from dataclasses import replace

    snap = generate_demo_snapshot(n_players=5)
    players = [replace(p, espn_id=1000 + i) for i, p in enumerate(snap.players)]
    snap = replace(snap, players=tuple(players))
    live = pd.DataFrame(
        {
            "espn_id": [1000, 1001, 1002],
            "injury_status": ["ACTIVE", "ACTIVE", "OUT"],
            "percent_owned": [50.0, 60.0, 1.0],
            "team": ["BOS", None, "MIL"],
            "fetched_at": ["t", "t", "t"],
        }
    )
    ov = status_overlay(snap, live)
    assert ov[players[0].player_id]["injury_status"] == "ACTIVE" and ov[players[0].player_id]["team"] == "BOS"
    assert ov[players[1].player_id]["injury_status"] == "NO_TEAM" and ov[players[1].player_id]["team"] is None
    assert ov[players[2].player_id]["injury_status"] == "OUT"
    assert ov[players[3].player_id]["injury_status"] == players[3].injury_status  # no live row: snapshot status


def _frame(status: str, fetched_at: str) -> pd.DataFrame:
    return pd.DataFrame(
        [{"espn_id": 1, "injury_status": status, "percent_owned": 5.0, "team": "OKC", "fetched_at": fetched_at}]
    )


def test_the_previous_day_status_is_kept_once_per_us_day(tmp_path):
    from app.season.live_status import read_previous_status, write_live_status

    assert read_previous_status(tmp_path, 7) is None
    write_live_status(tmp_path, 7, _frame("OUT", "2026-12-02T15:00:00+00:00"))
    write_live_status(tmp_path, 7, _frame("OUT", "2026-12-02T20:00:00+00:00"))  # same US day: nothing kept
    assert read_previous_status(tmp_path, 7) is None
    write_live_status(tmp_path, 7, _frame("ACTIVE", "2026-12-03T15:00:00+00:00"))
    write_live_status(tmp_path, 7, _frame("ACTIVE", "2026-12-03T23:00:00+00:00"))  # later the same day
    prev = read_previous_status(tmp_path, 7)
    assert prev is not None and prev["injury_status"].iloc[0] == "OUT"
