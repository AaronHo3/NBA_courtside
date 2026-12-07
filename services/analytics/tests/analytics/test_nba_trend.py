from datetime import date, timedelta

import pandas as pd
import pytest

from app.analytics import rating
from app.analytics.composite import ComponentSpec, compute_composite
from app.analytics.rating_trend import (
    TREND_COMPONENTS,
    composite_scores,
    nba_trend,
    positions_of,
    trend_from_logs,
)
from app.data.db import Database
from app.data.repositories.rankings import LENS_INDEX

START = date(2025, 10, 21)


def _game(pid, day, *, team="AAA", mins=20.0, pts=10, ast=2, reb=4, stl=1, blk=1, tov=1, pm=0):
    return {
        "player_id": pid,
        "team_abbreviation": team,
        "game_date": START + timedelta(days=day),
        "min": mins,
        "pts": pts,
        "ast": ast,
        "reb": reb,
        "stl": stl,
        "blk": blk,
        "tov": tov,
        "fga": 8,
        "fta": 2,
        "plus_minus": pm,
    }


def _logs(rows):
    return pd.DataFrame(rows)


def _context(ids, position="G"):
    return pd.DataFrame(
        {"player_id": ids, "full_name": [f"P{i}" for i in ids], "position": [position] * len(ids)}
    )


def _three_players(days=12):
    """Three players with distinct, stable production over ``days`` games (one a day)."""
    rows = []
    for d in range(days):
        rows.append(_game(1, d, pts=30, pm=8))
        rows.append(_game(2, d, pts=15, pm=0))
        rows.append(_game(3, d, pts=5, pm=-8))
    return _logs(rows)


def _series(trends):
    return {t.player_id: {p.date: p.ovr for p in t.points} for t in trends}


def test_positions_of():
    assert positions_of("F-C") == ("F", "C")
    assert positions_of("G") == ("G",)
    assert positions_of(None) == ()
    assert positions_of("") == ()


def test_trend_components_swap_net_rating():
    balanced = LENS_INDEX["balanced"].components
    expected = [
        ("pm_per_min", c.weight, c.higher_is_better)
        if c.metric == "net_rating"
        else (c.metric, c.weight, c.higher_is_better)
        for c in balanced
    ]
    assert [(c.metric, c.weight, c.higher_is_better) for c in TREND_COMPONENTS] == expected


def test_point_only_after_eligibility():
    dates, trends = trend_from_logs(_three_players(12), _context([1, 2, 3]))
    s = _series(trends)
    tenth = START + timedelta(days=9)
    assert all(d not in s[1] for d in dates if d < tenth)
    assert s[1][tenth] == 99
    assert s[3][tenth] == 40


def test_as_of_uses_only_earlier_games():
    base = _three_players(14)
    changed = base.copy()
    late = changed["game_date"] == START + timedelta(days=13)
    changed.loc[late & (changed["player_id"] == 3), "pts"] = 200
    _, a = trend_from_logs(base, _context([1, 2, 3]))
    _, b = trend_from_logs(changed, _context([1, 2, 3]))
    cutoff = START + timedelta(days=12)
    for pid in (1, 2, 3):
        sa = {d: v for d, v in _series(a)[pid].items() if d <= cutoff}
        sb = {d: v for d, v in _series(b)[pid].items() if d <= cutoff}
        assert sa == sb


def test_ties_share_higher_ovr():
    rows = []
    for d in range(10):
        rows += [
            _game(1, d, pts=30, pm=5),
            _game(2, d, pts=20),
            _game(4, d, pts=20),
            _game(3, d, pts=5, pm=-5),
        ]
    _, trends = trend_from_logs(_logs(rows), _context([1, 2, 3, 4]))
    last = START + timedelta(days=9)
    s = _series(trends)
    assert s[2][last] == s[4][last]
    # four players: positions 0..3 → 99, 79/80, 60, 40; the tie takes the higher (position 1)
    assert s[2][last] == round(40 + 59 * 2 / 3)


def test_traded_player_is_one_series():
    rows = []
    for d in range(12):
        team = "AAA" if d < 6 else "BBB"
        rows += [
            _game(1, d, team=team, pts=30, pm=8),
            _game(2, d, pts=15),
            _game(3, d, pts=5, pm=-8),
        ]
    _, trends = trend_from_logs(_logs(rows), _context([1, 2, 3]))
    ones = [t for t in trends if t.player_id == 1]
    assert len(ones) == 1
    assert ones[0].team == "BBB"
    assert ones[0].points[0].date == START + timedelta(days=9)


def test_idle_player_keeps_a_point_each_date():
    rows = []
    for d in range(14):
        rows += [_game(2, d, pts=15), _game(3, d, pts=5, pm=-8)]
        if d < 11:
            rows.append(_game(1, d, pts=30, pm=8))
    dates, trends = trend_from_logs(_logs(rows), _context([1, 2, 3]))
    s = _series(trends)
    for d in dates:
        if d >= START + timedelta(days=10):
            assert d in s[1]


def test_no_logs_returns_empty():
    assert trend_from_logs(_logs([]), _context([])) == ([], [])


@pytest.fixture(scope="module")
def db(demo_layout):
    return Database(demo_layout)


def test_latest_matches_static_rank_with_the_same_components(db):
    """With net rating left out of both, the rebuild at the last date reproduces the static NBA OVR."""
    season = rating.current_regular_season(db)
    components = tuple(c for c in LENS_INDEX["balanced"].components if c.metric != "net_rating")
    logs = db.query(
        "SELECT * FROM player_game_logs WHERE season = ? AND season_type = ?",
        [season, rating.SEASON_TYPE],
    )
    ctx = db.query("SELECT player_id, full_name, position FROM players")
    dates, trends = trend_from_logs(logs, ctx, components=components)
    rebuilt = {t.player_id: t.points[-1].ovr for t in trends if t.points[-1].date == dates[-1]}

    from app.data.repositories.rankings import rank

    df, _ = rank(db, season, rating.SEASON_TYPE, list(components), min_gp=10, min_minutes=100.0)
    eligible = df[df["eligible"].fillna(False).astype(bool)]
    n = len(eligible)
    pos = eligible["score"].rank(ascending=False, method="min").astype(int) - 1
    static = {
        int(p): rating._ovr_for_position(int(i), n)
        for p, i in zip(eligible["player_id"], pos, strict=True)
    }
    assert set(rebuilt) == set(static)
    mismatched = [p for p in static if abs(rebuilt[p] - static[p]) > 1]
    assert not mismatched


def test_nba_trend_reads_the_season(db):
    season = rating.current_regular_season(db)
    dates, trends = nba_trend(db, season)
    assert dates == sorted(dates)
    assert trends and all(40 <= p.ovr <= 99 for t in trends for p in t.points)
    assert all(isinstance(c, ComponentSpec) for c in TREND_COMPONENTS)


def test_composite_scores_match_compute_composite():
    rows = []
    for pid in range(1, 30):
        rows.append(
            {
                "pts": pid * 1.3 % 17,
                "ast": pid % 7,
                "reb": (pid * 5) % 11,
                "stl": pid % 3,
                "blk": pid % 4,
                "tov": pid % 5,
                "ts_pct": 0.45 + (pid % 9) / 100,
                "pm_per_min": (pid % 13 - 6) / 40,
            }
        )
    frame = pd.DataFrame(rows, index=range(1, 30))
    frame.loc[5, "ts_pct"] = None
    expected = compute_composite(frame, list(TREND_COMPONENTS), normalization="percentile")
    expected = expected[expected["eligible"]]["score"].astype(float)
    got = composite_scores(frame, TREND_COMPONENTS)
    assert list(got.index) == list(expected.index)
    assert (got - expected).abs().max() < 1e-9
