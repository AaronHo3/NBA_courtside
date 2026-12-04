"""In-season punt finder: the analytic team week, category and week win probabilities, greedy swaps."""

from __future__ import annotations

import numpy as np
import pytest

from app.demo.generate import generate_demo_snapshot
from app.engine.categories import PRIM_IDX
from app.engine.layer_a import standardized
from app.league.config import demo_league_config
from app.season.punt import PuntInputs, _probs, _win, cat_win_probs, find_punts, team_week, week_win_prob


@pytest.fixture(scope="module")
def snap():
    return generate_demo_snapshot(n_players=120)


@pytest.fixture(scope="module")
def league():
    return demo_league_config()


def test_week_win_prob_counts_majorities():
    assert week_win_prob(np.array([1.0, 1.0, 0.0])) == pytest.approx(1.0)
    assert week_win_prob(np.array([0.5, 0.5, 0.5])) == pytest.approx(0.5)
    assert week_win_prob(np.array([0.5, 0.5])) == pytest.approx(0.25)  # 1-1 is not a win


def test_team_week_counting_mean_is_rate_times_counted_games(snap, league):
    gpw = np.full(snap.n, 3.0)
    tw = team_week(snap, league.categories, [0, 1], np.array([1.0, 0.5]), gpw)
    avail = np.clip(snap.games[[0, 1]] / 82, 0, 1)
    j = [c.key for c in league.categories].index("REB")
    expected = (snap.per_game[[0, 1], PRIM_IDX["REB"]] * np.array([1.0, 0.5]) * 3.0 * avail).sum()
    assert tw.mean[j] == pytest.approx(expected)
    assert (tw.var > 0).all()


def test_better_team_is_favoured_and_turnovers_flip(snap, league):
    gpw = np.full(snap.n, 3.5)
    value = standardized(snap, league).z_per_game.sum(axis=1)
    order = np.argsort(-value)
    good, bad = list(order[:10]), list(order[-10:])
    a = team_week(snap, league.categories, good, np.ones(10), gpw)
    b = team_week(snap, league.categories, bad, np.ones(10), gpw)
    p = cat_win_probs(a, b, league.categories)
    assert week_win_prob(p) > 0.8
    keys = [c.key for c in league.categories]
    if "TOV" in keys:  # the stars turn it over more: losing turnovers is the expected trade-off
        assert p[keys.index("TOV")] < 0.5


def test_find_punts_never_reports_a_move_that_lowers_the_win_chance(snap, league):
    gpw = np.full(snap.n, 3.5)
    value = standardized(snap, league).z_per_game.sum(axis=1)
    order = [int(i) for i in np.argsort(-value)]
    opp = [team_week(snap, league.categories, order[k : k + 40 : 4], np.ones(10), gpw) for k in range(3)]
    mine = tuple(order[60:70])
    fas = tuple(order[40:60])
    inp = PuntInputs(snap, league, mine, tuple(opp), fas, gpw, lambda idx: np.ones(len(idx)))
    report = find_punts(inp, max_swaps=2, pool_size=6)
    assert report.scenarios[0].punt is None  # balanced first
    assert {r.punt for r in report.scenarios[1:]} == {c.key for c in league.categories}
    assert report.scenarios[0].win_prob >= report.baseline.win_prob  # balanced moves only ever help
    for r in report.scenarios:
        assert len(r.swaps) <= 2 and all(s.gain > 0 for s in r.swaps)
        assert r.plan_win_prob <= r.win_prob + 1e-9  # conceding a category can only lower the chance
    keys = [c.key for c in league.categories]
    for r in report.scenarios[1:]:
        # a plan's moves never leave it worse than keeping the roster under the same punt
        assert r.plan_win_prob >= round(_win(_probs(inp, mine), keys.index(r.punt)), 4) - 1e-4
    assert report.scenarios[0].swaps  # better free agents than the roster exist, so the balanced plan adds one
    wins = [r.win_prob for r in report.scenarios[1:]]
    assert wins == sorted(wins, reverse=True)
