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


def test_ratings_for_an_earlier_season(client):
    latest = client.get("/api/ratings/nba").json()["meta"]["season"]
    start = int(latest[:4]) - 1
    earlier = f"{start}-{str(start + 1)[-2:]}"
    body = client.get("/api/ratings/nba", params={"season": earlier}).json()
    assert body["meta"]["season"] == earlier
    assert any(r["ovr"] is not None for r in body["data"])
    assert body["data"] != client.get("/api/ratings/nba").json()["data"]
    default = client.get("/api/ratings/nba", params={"season": latest}).json()
    assert default["data"] == client.get("/api/ratings/nba").json()["data"]


def test_ratings_season_is_validated(client):
    assert client.get("/api/ratings/nba", params={"season": "2025"}).status_code == 422


def test_ratings_for_a_season_with_no_rows_is_empty(client):
    body = client.get("/api/ratings/nba", params={"season": "1999-00"}).json()
    assert body["meta"]["season"] == "1999-00"
    assert body["data"] == []
