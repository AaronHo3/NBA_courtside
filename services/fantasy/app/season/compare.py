"""Two players side by side for the user's team: what each does per category, weighted by what the
team needs (DEC-38).

Need comes from where the user's roster ranks in each category among the league's teams: the sum of
per-game category z over each team's players who are not on IR. A category the team ranks last in
weighs 1.5, one it leads weighs 0.5, linearly between. The plain per-game value (sum of z) and the
need-weighted value are both reported, so the screen can show when they disagree. Pure: no I/O.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

import numpy as np

from app.draft.events import DraftState
from app.engine.layer_a import standardized
from app.projections.snapshot import Snapshot

WEAK_SHARE = 1 / 3  # bottom third of the league in a category counts as a weakness
NEED_MIN, NEED_MAX = 0.5, 1.5


@dataclass(frozen=True)
class TeamNeeds:
    keys: tuple[str, ...]
    ranks: dict[str, int]  # 1 = best in the league
    n_teams: int
    weak: tuple[str, ...]  # bottom third, weakest first
    strong: tuple[str, ...]  # top third, strongest first
    weights: dict[str, float]


@dataclass(frozen=True)
class CompareSide:
    player_id: str
    z: dict[str, float]  # per-game z on the in-season snapshot
    value: float  # sum of z
    need_value: float  # z weighted by the team's needs
    preseason_value: float  # sum of per-game z on the session's snapshot before in-season blends


@dataclass(frozen=True)
class Comparison:
    a: CompareSide
    b: CompareSide
    delta: dict[str, float]  # a - b per category
    value_delta: float
    need_delta: float


def needs_from_team_z(team_z: Mapping[str, np.ndarray], user_id: str, keys: Sequence[str]) -> TeamNeeds:
    """Ranks and need weights from each team's per-category strength (higher = better)."""
    ids = list(team_z)
    n = len(ids)
    matrix = np.array([team_z[m] for m in ids])
    u = ids.index(user_id)
    ranks: dict[str, int] = {}
    weights: dict[str, float] = {}
    for j, k in enumerate(keys):
        rank = 1 + int((matrix[:, j] > matrix[u, j]).sum())
        ranks[k] = rank
        weights[k] = NEED_MIN + (NEED_MAX - NEED_MIN) * ((rank - 1) / (n - 1) if n > 1 else 0.5)
    cut = int(round(n * WEAK_SHARE))  # under three teams nothing is a strength or a weakness
    weak = tuple(sorted((k for k in keys if cut and ranks[k] > n - cut), key=lambda k: -ranks[k]))
    strong = tuple(sorted((k for k in keys if cut and ranks[k] <= cut), key=lambda k: ranks[k]))
    return TeamNeeds(tuple(keys), ranks, n, weak, strong, {k: round(w, 3) for k, w in weights.items()})


def team_needs(snap: Snapshot, state: DraftState, ir_player_ids: frozenset[str]) -> TeamNeeds:
    league = state.league
    z = standardized(snap, league).z_per_game
    keys = [c.key for c in league.categories]
    team_z: dict[str, np.ndarray] = {}
    for mid, roster in state.current_rosters().items():
        idx = [snap.index[p] for p in roster if p in snap.index and p not in ir_player_ids]
        team_z[mid] = z[idx].sum(axis=0) if idx else np.zeros(len(keys))
    return needs_from_team_z(team_z, league.user_manager_id, keys)


def _side(base: Snapshot, adjusted: Snapshot, state: DraftState, pid: str, needs: TeamNeeds) -> CompareSide:
    league = state.league
    keys = needs.keys
    z = standardized(adjusted, league).z_per_game[adjusted.index[pid]]
    z0 = standardized(base, league).z_per_game[base.index[pid]]
    w = np.array([needs.weights[k] for k in keys])
    return CompareSide(
        player_id=pid,
        z={k: round(float(v), 3) for k, v in zip(keys, z, strict=True)},
        value=round(float(z.sum()), 3),
        need_value=round(float(z @ w), 3),
        preseason_value=round(float(z0.sum()), 3),
    )


def compare_players(
    base: Snapshot, adjusted: Snapshot, state: DraftState, a: str, b: str, needs: TeamNeeds
) -> Comparison:
    sa, sb = _side(base, adjusted, state, a, needs), _side(base, adjusted, state, b, needs)
    return Comparison(
        a=sa,
        b=sb,
        delta={k: round(sa.z[k] - sb.z[k], 3) for k in needs.keys},
        value_delta=round(sa.value - sb.value, 3),
        need_delta=round(sa.need_value - sb.need_value, 3),
    )
