"""Team needs from category ranks, and the need weights the season compare uses."""

from __future__ import annotations

import numpy as np
import pytest

from app.season.compare import needs_from_team_z

KEYS = ("PTS", "REB", "BLK")


def test_ranks_weights_and_weak_categories():
    team_z = {
        "me": np.array([5.0, -3.0, 0.0]),
        "a": np.array([1.0, 2.0, 1.0]),
        "b": np.array([0.0, 1.0, -1.0]),
    }
    needs = needs_from_team_z(team_z, "me", KEYS)
    assert needs.ranks == {"PTS": 1, "REB": 3, "BLK": 2}
    assert needs.weights == {"PTS": 0.5, "REB": 1.5, "BLK": 1.0}
    assert needs.weak == ("REB",) and needs.strong == ("PTS",)
    assert needs.n_teams == 3


def test_ties_share_the_better_rank():
    team_z = {"me": np.array([1.0, 1.0, 1.0]), "a": np.array([1.0, 0.0, 2.0])}
    needs = needs_from_team_z(team_z, "me", KEYS)
    assert needs.ranks["PTS"] == 1 and needs.ranks["BLK"] == 2
    assert needs.weights["BLK"] == pytest.approx(1.5)


def test_a_one_team_league_has_neutral_weights():
    needs = needs_from_team_z({"me": np.zeros(3)}, "me", KEYS)
    assert set(needs.weights.values()) == {1.0}
