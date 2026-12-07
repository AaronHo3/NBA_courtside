from app.analytics import rating_trend


def test_trends_default_season_is_latest(client):
    body = client.get("/api/trends/nba").json()
    assert body["success"] is True
    meta = body["meta"]
    assert meta["seasons"]
    assert meta["season"] == meta["seasons"][0]
    assert meta["seasons"] == sorted(meta["seasons"], reverse=True)


def test_trends_rows_carry_source_and_fetched_at(client):
    rows = client.get("/api/trends/nba").json()["data"]
    assert rows
    for row in rows:
        assert {
            "player_id",
            "name",
            "team",
            "positions",
            "points",
            "source",
            "fetched_at",
        } <= row.keys()
        assert row["source"] == "demo"
        assert row["points"] and {"date", "ovr"} <= row["points"][0].keys()


def test_trends_meta_label_and_dates(client):
    meta = client.get("/api/trends/nba").json()["meta"]
    assert meta["label"] == "Trend OVR — uses plus/minus in place of net rating"
    assert meta["label"] == rating_trend.LABEL
    assert meta["min_gp"] == 10
    assert meta["min_minutes"] == 100
    assert meta["dates"] == sorted(meta["dates"])
    assert meta["latest_date"] == meta["dates"][-1]
    assert meta["reason"] is None


def test_past_season_is_selectable(client):
    seasons = client.get("/api/trends/nba").json()["meta"]["seasons"]
    older = seasons[-1]
    meta = client.get("/api/trends/nba", params={"season": older}).json()["meta"]
    assert meta["season"] == older


def test_no_logs_season_is_empty(client):
    res = client.get("/api/trends/nba", params={"season": "1900-01"})
    assert res.status_code == 200
    body = res.json()
    assert body["data"] == []
    assert body["meta"]["reason"] == "no game logs for this season"
    assert body["meta"]["latest_date"] is None
