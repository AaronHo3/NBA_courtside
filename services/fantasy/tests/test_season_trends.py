"""Fantasy OVR trend: the in-season Fantasy OVR rebuilt for each game date from stored game logs."""

from __future__ import annotations

from dataclasses import replace
from datetime import date, timedelta

import pandas as pd
import pytest

from app.demo.generate import generate_demo_snapshot
from app.engine.rating import ratings
from app.league.config import demo_league_config
from app.season.minutes import MinutesBlendConfig, adjust_minutes
from app.season.rates import DEFAULT_RATES, blend_rates
from app.season.trends import FANTASY_POSITIONS, cached_fantasy_trend, fantasy_trend

START = date(2026, 10, 21)
LOG_COLS = ("pts", "reb", "ast", "stl", "blk", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "tov")


@pytest.fixture(scope="module")
def snap():
    base = generate_demo_snapshot(n_players=120, seed=7)
    players = tuple(replace(p, nba_id=i + 1) for i, p in enumerate(base.players))
    return replace(base, players=players)


@pytest.fixture(scope="module")
def league():
    return demo_league_config()


def _logs(n_players: int = 40, days: int = 6) -> pd.DataFrame:
    rows = []
    for d in range(days):
        for nba_id in range(1, n_players + 1):
            mins = 8.0 + (nba_id * 7 + d * 3) % 30
            rows.append(
                {
                    "nba_id": nba_id,
                    "game_date": START + timedelta(days=d),
                    "min": mins,
                    **{c: float((nba_id + d) % 5 + 1) for c in LOG_COLS},
                    "fga": 10.0,
                    "fta": 4.0,
                }
            )
    return pd.DataFrame(rows)


def _card(snap, league, logs, overrides, blend):
    """Today's card OVR, built the way ``season/service.py::in_season`` builds it."""
    adjusted, _ = adjust_minutes(snap, logs, overrides, MinutesBlendConfig(), blend=blend)
    if blend and logs is not None:
        adjusted, _ = blend_rates(snap, adjusted, logs, DEFAULT_RATES)
    return {pid: r.ovr for pid, r in ratings(adjusted, league).items()}


def _by_id(trends):
    return {t.player_id: t for t in trends}


def test_dates_are_the_day_before_then_each_game_date(snap, league):
    dates, _ = fantasy_trend(snap, league, _logs(days=4), {}, blend=True)
    assert dates == [START - timedelta(days=1), *(START + timedelta(days=d) for d in range(4))]


def test_first_point_is_preseason_rating(snap, league):
    _, trends = fantasy_trend(snap, league, _logs(), {"demo:0": 36.0}, blend=True)
    pre = {pid: r.ovr for pid, r in ratings(snap, league).items()}
    for t in trends:
        assert t.points[0][1] == pre[t.player_id]


def test_latest_point_equals_in_season_card(snap, league):
    logs = _logs()
    overrides = {snap.players[3].player_id: 34.0}
    _, trends = fantasy_trend(snap, league, logs, overrides, blend=True)
    card = _card(snap, league, logs, overrides, blend=True)
    assert {t.player_id: t.points[-1][1] for t in trends} == card


def test_blend_off_is_flat(snap, league):
    logs = _logs()
    _, trends = fantasy_trend(snap, league, logs, {}, blend=False)
    for t in trends:
        assert len({v for _, v in t.points}) == 1
    card = _card(snap, league, logs, {}, blend=False)
    assert {t.player_id: t.points[-1][1] for t in trends} == card


def test_override_applies_from_first_game_date(snap, league):
    pid = snap.players[50].player_id
    _, plain = fantasy_trend(snap, league, _logs(), {}, blend=False)
    _, over = fantasy_trend(snap, league, _logs(), {pid: 40.0}, blend=False)
    a, b = _by_id(plain)[pid], _by_id(over)[pid]
    assert a.points[0] == b.points[0]
    assert b.points[1][1] > a.points[1][1]


def test_every_snapshot_player_has_a_point_every_date(snap, league):
    dates, trends = fantasy_trend(snap, league, _logs(), {}, blend=True)
    assert len(trends) == len(snap.players)
    assert all([d for d, _ in t.points] == dates for t in trends)


def test_positions_are_espn_eligibility_only(snap, league):
    _, trends = fantasy_trend(snap, league, _logs(), {}, blend=True)
    assert all(set(t.positions) <= set(FANTASY_POSITIONS) for t in trends)
    assert any(t.positions for t in trends)
    order = {p: i for i, p in enumerate(FANTASY_POSITIONS)}
    assert all(list(t.positions) == sorted(t.positions, key=order.__getitem__) for t in trends)


def test_no_logs_is_empty(snap, league):
    assert fantasy_trend(snap, league, None, {}, blend=True) == ([], [])
    assert fantasy_trend(snap, league, _logs(days=0), {}, blend=True) == ([], [])


def test_cache_key_includes_blend_and_overrides(snap, league):
    logs = _logs()
    flat = cached_fantasy_trend(snap, league, logs, "f1", {}, blend=False)
    blended = cached_fantasy_trend(snap, league, logs, "f1", {}, blend=True)
    assert flat is not blended
    again = cached_fantasy_trend(snap, league, logs, "f1", {}, blend=True)
    assert again is blended
    other = cached_fantasy_trend(snap, league, logs, "f1", {snap.players[2].player_id: 30.0}, blend=True)
    assert other is not blended
