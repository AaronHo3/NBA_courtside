import pytest

from app.analytics import rating
from app.analytics.rating import current_regular_season, nba_ratings, tier_for
from app.data.db import Database
from app.data.repositories.rankings import LENS_INDEX, rank


@pytest.fixture(scope="module")
def db(demo_layout):
    return Database(demo_layout)


@pytest.fixture(scope="module")
def season(db):
    return current_regular_season(db)


def _by_id(ratings):
    return {r.player_id: r for r in ratings}


def test_tier_for_thresholds():
    assert tier_for(95) == "Pink Diamond"
    assert tier_for(94) == "Diamond"
    assert tier_for(60) == "Gold"
    assert tier_for(59) == "Silver"
    assert tier_for(49) == "Bronze"
    assert tier_for(None) is None


def test_top_eligible_is_99_and_bottom_is_40(db, season):
    rated = [r.ovr for r in nba_ratings(db, season) if r.ovr is not None]
    assert len(rated) >= 2
    assert max(rated) == 99
    assert min(rated) == 40
    assert all(40 <= o <= 99 for o in rated)


def test_order_follows_the_balanced_lens(db, season):
    df, _ = rank(db, season, "Regular Season", list(LENS_INDEX["balanced"].components))
    eligible = df[df["eligible"]].sort_values("score", ascending=False)
    ratings = _by_id(nba_ratings(db, season))
    ovrs = [ratings[int(pid)].ovr for pid in eligible["player_id"]]
    assert ovrs == sorted(ovrs, reverse=True)
    assert all(
        ratings[int(pid)].tier == tier_for(ratings[int(pid)].ovr) for pid in eligible["player_id"]
    )


def test_under_minimums_is_unrated(db, season):
    ps = db.query(
        "SELECT player_id, gp, min FROM player_season WHERE season = ? AND season_type = 'Regular Season'",
        [season],
    )
    low = ps[(ps["gp"].fillna(0) < 10) | (ps["min"].fillna(0) < 100)]
    assert not low.empty, "demo data should include a player under the minimums"
    ratings = _by_id(nba_ratings(db, season))
    full = ps.groupby("player_id")[["gp", "min"]].max()
    checked = 0
    for pid, row in full.iterrows():
        if row["gp"] < 10 or row["min"] < 100:
            r = ratings[int(pid)]
            assert r.ovr is None and r.tier is None
            assert r.reason == "not enough games"
            checked += 1
    assert checked > 0


def test_missing_component_is_unrated(db, season, monkeypatch):
    real_rank = rating.rank

    def rank_with_a_gap(*args, **kwargs):
        df, meta = real_rank(*args, **kwargs)
        df = df.copy()
        first = df.index[df["eligible"]][0]
        df.loc[first, "eligible"] = False
        df.loc[first, "score"] = float("nan")
        return df, meta

    monkeypatch.setattr(rating, "rank", rank_with_a_gap)
    df, _ = real_rank(db, season, "Regular Season", list(LENS_INDEX["balanced"].components))
    gap_id = int(df[df["eligible"]].iloc[0]["player_id"])
    r = _by_id(nba_ratings(db, season))[gap_id]
    assert r.ovr is None and r.tier is None
    assert r.reason == "missing components"


def test_rates_only_the_latest_regular_season(db, season):
    newest = db.scalar("SELECT max(season) FROM player_season WHERE season_type = 'Regular Season'")
    assert season == newest
    current_ids = set(
        db.query(
            "SELECT DISTINCT player_id FROM player_season WHERE season = ? AND season_type = 'Regular Season'",
            [season],
        )["player_id"].astype(int)
    )
    ids = {r.player_id for r in nba_ratings(db, season)}
    assert ids == current_ids
    older = set(
        db.query(
            "SELECT DISTINCT player_id FROM player_season WHERE season < ? AND season_type = 'Regular Season'",
            [season],
        )["player_id"].astype(int)
    )
    assert not (older - current_ids) & ids
