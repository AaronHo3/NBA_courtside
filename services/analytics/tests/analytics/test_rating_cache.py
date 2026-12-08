from datetime import datetime

from app.analytics import rating, rating_trend

T1 = datetime(2026, 12, 1)
T2 = datetime(2026, 12, 2)


def test_ratings_cache_keeps_only_the_latest_data_version(monkeypatch):
    rating._CACHE.clear()
    monkeypatch.setattr(rating, "current_regular_season", lambda db: "2026-27")
    monkeypatch.setattr(rating, "nba_ratings", lambda db, season: [])
    rating.cached_nba_ratings(None, "nba", T1)
    rating.cached_nba_ratings(None, "demo", T1)
    rating.cached_nba_ratings(None, "nba", T2)
    assert set(rating._CACHE) == {("demo", T1, "2026-27"), ("nba", T2, "2026-27")}


def test_trend_cache_keeps_only_the_latest_data_version(monkeypatch):
    rating_trend._CACHE.clear()
    monkeypatch.setattr(rating_trend, "nba_trend", lambda db, season: ([], []))
    rating_trend.cached_nba_trend(None, "nba", T1, "2026-27")
    rating_trend.cached_nba_trend(None, "nba", T1, "2025-26")
    rating_trend.cached_nba_trend(None, "nba", T2, "2026-27")
    assert set(rating_trend._CACHE) == {("nba", T2, "2026-27")}
