"""In-season punt finder: would giving up one category on purpose win more weeks? (DEC-38)

Each team's week is a normal approximation of the engine's simulation (``simulate_players_week``):
counting stats are Poisson with a log-normal usage factor, so a player's weekly variance is
mean + (usage_sigma * mean)^2; shooting percentages are makes over attempts with binomial noise
plus the spread of the players' own rates. Who counts each day and how many games each player plays
come from the same helpers as the power rankings. That makes one roster evaluation a few array sums,
so thousands of "add X, drop Y" variations can be scored in a request.

For every scenario (no punt, or punt one category) the free-agent pool is ranked by per-game value
with the punted category's weight set to zero, and up to ``max_swaps`` adds are chosen greedily
(best add for the best drop each round) to maximise the average chance of winning a week against
every other team while conceding the punted category (needing a majority of the rest), which is how
a punt is played. Each plan is then scored honestly with every category in play (``win_prob``), so a
punt only ranks well when its moves gain more elsewhere than the punted category loses. Pure: no I/O.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass

import numpy as np
from scipy.stats import norm

from app.engine.categories import PRIM_IDX
from app.engine.layer_a import standardized
from app.engine.simulation import SEASON_GAMES, USAGE_SIGMA
from app.league.config import CategoryDef, CategoryKind, LeagueConfig
from app.projections.snapshot import Snapshot

Weights = Callable[[list[int]], np.ndarray]  # roster indices -> expected counted share per player


@dataclass(frozen=True)
class TeamWeek:
    mean: np.ndarray  # [C] expected weekly value per category (ratio cats: the percentage)
    var: np.ndarray  # [C]


@dataclass(frozen=True)
class Swap:
    add: str
    drop: str
    gain: float  # change in the plan's week-win probability (punted category conceded) from this move


@dataclass(frozen=True)
class PuntResult:
    punt: str | None  # category key, None = balanced
    swaps: tuple[Swap, ...]
    win_prob: float  # average P(win the week) vs every opponent after the swaps, every category in play
    plan_win_prob: float  # the same with the punted category counted as lost every week
    expected_cats: float
    cat_win_prob: dict[str, float]


@dataclass(frozen=True)
class PuntReport:
    baseline: PuntResult  # no moves
    scenarios: tuple[PuntResult, ...]  # balanced first, then one per category, best first


def team_week(
    snap: Snapshot, cats: Sequence[CategoryDef], idx: Sequence[int], counted: np.ndarray, gpw: np.ndarray
) -> TeamWeek:
    """Expected weekly category values and variances for players ``idx`` with counted shares ``counted``."""
    if not len(idx):
        z = np.zeros(len(cats))
        return TeamWeek(z, np.ones(len(cats)))
    ii = np.asarray(idx)
    avail = np.clip(snap.games[ii] / SEASON_GAMES, 0.0, 1.0)
    g = np.asarray(counted) * gpw[ii] * avail  # expected counted games this week per player
    pg = snap.per_game[ii]
    mean, var = np.zeros(len(cats)), np.zeros(len(cats))
    for j, c in enumerate(cats):
        if c.kind == CategoryKind.ratio:
            made, att = pg[:, PRIM_IDX[c.numerator]] * g, pg[:, PRIM_IDX[c.denominator]] * g
            a = att.sum()
            pct = made.sum() / a if a > 0 else 0.0
            rate = np.divide(made, att, out=np.zeros_like(made), where=att > 0)
            mean[j] = pct
            var[j] = float((att * (rate * (1 - rate) + (rate - pct) ** 2)).sum() / a**2) if a > 0 else 1.0
        else:
            m = pg[:, PRIM_IDX[c.key]] * g
            mean[j] = m.sum()
            var[j] = float((m + (USAGE_SIGMA * m) ** 2).sum())
    return TeamWeek(mean, np.maximum(var, 1e-9))


def cat_win_probs(a: TeamWeek, b: TeamWeek, cats: Sequence[CategoryDef]) -> np.ndarray:
    sign = np.array([1.0 if c.higher_is_better else -1.0 for c in cats])
    return norm.cdf(sign * (a.mean - b.mean) / np.sqrt(a.var + b.var))


def week_win_prob(p: np.ndarray) -> float:
    """P(win more categories than you lose) from independent category win probabilities (no ties)."""
    dist = np.zeros(len(p) + 1)
    dist[0] = 1.0
    for q in p:
        dist[1:] = dist[1:] * (1 - q) + dist[:-1] * q
        dist[0] *= 1 - q
    n = len(p)
    return float(dist[n // 2 + 1 :].sum())


@dataclass(frozen=True)
class PuntInputs:
    snap: Snapshot
    league: LeagueConfig
    roster: tuple[int, ...]  # the user's players who count (IR and no-team excluded)
    opponents: tuple[TeamWeek, ...]
    free_agents: tuple[int, ...]  # candidate adds (available, not OUT)
    gpw: np.ndarray
    weights: Weights


def _probs(inp: PuntInputs, roster: Sequence[int]) -> np.ndarray:
    """[opponents, categories] win probabilities for this roster."""
    cats = inp.league.categories
    mine = team_week(inp.snap, cats, roster, inp.weights(list(roster)), inp.gpw)
    if not inp.opponents:
        return np.zeros((1, len(cats)))
    return np.array([cat_win_probs(mine, o, cats) for o in inp.opponents])


def _win(probs: np.ndarray, conceded: int | None = None) -> float:
    """Average week-win probability; ``conceded`` is a category the plan expects to lose every week."""
    if conceded is not None:
        probs = probs.copy()
        probs[:, conceded] = 0.0
    return float(np.mean([week_win_prob(p) for p in probs]))


def _result(
    inp: PuntInputs, punt: str | None, conceded: int | None, roster: Sequence[int], swaps: tuple[Swap, ...]
) -> PuntResult:
    probs = _probs(inp, roster)
    keys = [c.key for c in inp.league.categories]
    return PuntResult(
        punt=punt,
        swaps=swaps,
        win_prob=round(_win(probs), 4),
        plan_win_prob=round(_win(probs, conceded), 4),
        expected_cats=round(float(probs.sum(axis=1).mean()), 3),
        cat_win_prob={k: round(float(v), 4) for k, v in zip(keys, probs.mean(axis=0), strict=True)},
    )


def _scenario(inp: PuntInputs, punt: str | None, max_swaps: int, pool_size: int) -> PuntResult:
    """Greedy adds chosen for the plan (the punted category conceded); the result is scored both ways."""
    keys = [c.key for c in inp.league.categories]
    conceded = keys.index(punt) if punt else None
    z = standardized(inp.snap, inp.league).z_per_game
    value = z @ np.array([0.0 if k == punt else 1.0 for k in keys])
    pool = sorted(inp.free_agents, key=lambda i: -value[i])[:pool_size]
    roster = list(inp.roster)
    swaps: list[Swap] = []
    current = _win(_probs(inp, roster), conceded)
    for _ in range(max_swaps):
        best: tuple[float, int, int] | None = None
        for add in pool:
            if add in roster:
                continue
            for drop in roster:
                win = _win(_probs(inp, [add if r == drop else r for r in roster]), conceded)
                if best is None or win > best[0]:
                    best = (win, add, drop)
        if best is None or best[0] <= current + 1e-4:
            break
        win, add, drop = best
        roster = [add if r == drop else r for r in roster]
        swaps.append(Swap(inp.snap.players[add].player_id, inp.snap.players[drop].player_id, round(win - current, 4)))
        current = win
    return _result(inp, punt, conceded, roster, tuple(swaps))


def find_punts(inp: PuntInputs, max_swaps: int = 2, pool_size: int = 20) -> PuntReport:
    baseline = _result(inp, None, None, list(inp.roster), ())
    balanced = _scenario(inp, None, max_swaps, pool_size)
    punts = [_scenario(inp, c.key, max_swaps, pool_size) for c in inp.league.categories]
    punts.sort(key=lambda r: -r.win_prob)
    return PuntReport(baseline=baseline, scenarios=(balanced, *punts))
