"""Fantasy OVR rating (40-99) and tiers from per-game value."""

from __future__ import annotations

import numpy as np

from app.demo.generate import generate_demo_snapshot
from app.engine import layer_a
from app.engine.rating import Rating, ovr_from_values, ratings, tier_for
from app.league.config import demo_league_config


def test_tier_boundaries():
    assert tier_for(95) == "Pink Diamond"
    assert tier_for(94) == "Diamond"
    assert tier_for(60) == "Gold"
    assert tier_for(59) == "Silver"
    assert tier_for(49) == "Bronze"
    assert tier_for(40) == "Bronze"


def test_pool_maps_to_60_99_rest_to_40_59():
    values = np.array([5, 4, 3, 2, 1, 0], dtype=float)
    mask = np.array([True, True, True, False, False, False])
    assert ovr_from_values(values, mask).tolist() == [99, 80, 60, 59, 50, 40]


def test_constant_values_and_singletons():
    assert ovr_from_values(np.array([1.0, 0.0]), np.array([True, False])).tolist() == [99, 59]
    out = ovr_from_values(np.array([2.0, 2.0, 2.0, 1.0]), np.array([True, True, True, False]))
    assert out[0] == out[1] == out[2] == 80
    assert out[3] == 59


def test_ratings_uses_per_game_value():
    snap = generate_demo_snapshot(n_players=60)
    league = demo_league_config()
    out = ratings(snap, league)
    value = layer_a.standardized(snap, league).z_per_game.sum(axis=1)
    best = snap.players[int(np.argmax(value))].player_id
    assert out[best].ovr == 99
    assert set(out) == {p.player_id for p in snap.players}
    assert all(40 <= r.ovr <= 99 for r in out.values())
    assert all(isinstance(r, Rating) for r in out.values())
