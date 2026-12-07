from app.analytics import rating


def test_ratings_endpoint_envelope(client):
    body = client.get("/api/ratings/nba").json()
    assert body["success"] is True
    meta = body["meta"]
    assert meta["lens"] == "balanced"
    assert meta["min_gp"] == 10
    assert meta["min_minutes"] == 100
    assert meta["season_type"] == "Regular Season"
    assert meta["method"].startswith("Percentile of the Balanced lens")
    assert meta["method"].endswith("A user-defined index, not an official rating.")
    assert body["data"]
    for row in body["data"]:
        assert {"player_id", "ovr", "tier", "reason", "source", "fetched_at"} <= row.keys()


def test_demo_namespace_rows_say_source_demo(client):
    rows = client.get("/api/ratings/nba").json()["data"]
    assert all(r["source"] == "demo" for r in rows)


def test_ratings_are_cached_per_refresh(client, monkeypatch):
    rating._CACHE.clear()
    calls = {"n": 0}
    real_rank = rating.rank

    def counting(*args, **kwargs):
        calls["n"] += 1
        return real_rank(*args, **kwargs)

    monkeypatch.setattr(rating, "rank", counting)
    first = client.get("/api/ratings/nba").json()
    second = client.get("/api/ratings/nba").json()
    assert first["data"] == second["data"]
    assert calls["n"] == 1
