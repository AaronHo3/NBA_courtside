"""GET /api/sessions/{id}/season/trends: Fantasy OVR per game date for the session's league."""

from __future__ import annotations

from datetime import date

import pandas as pd

from app.league.config import demo_league_config
from app.season import game_logs as gl
from app.season import service


def _session(client) -> str:
    r = client.post("/api/sessions", json={"league": demo_league_config().model_dump(mode="json")})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _trends(client, sid):
    r = client.get(f"/api/sessions/{sid}/season/trends")
    assert r.status_code == 200, r.text
    return r.json()


def test_trends_endpoint_shape(client, monkeypatch):
    monkeypatch.setattr(service.gl, "today_for_games", lambda: date(2026, 11, 20))
    body = _trends(client, _session(client))
    assert body["is_demo"] is True and body["source"] == "demo"
    assert body["reason"] is None
    assert body["dates"] == sorted(body["dates"]) and len(body["dates"]) > 2
    assert body["overrides"] == 0
    s = body["series"][0]
    assert {"player_id", "name", "team", "positions", "points"} <= s.keys()
    assert [p["date"] for p in s["points"]] == body["dates"]
    assert all(40 <= p["ovr"] <= 99 for p in s["points"])


def test_demo_session_reads_demo_logs_only(client, monkeypatch, tmp_path):
    monkeypatch.setattr(service.gl, "today_for_games", lambda: date(2026, 11, 20))
    sid = _session(client)
    before = _trends(client, sid)
    service.trends_cache_clear()
    data_dir = client.app.state.ctx.settings.data_dir
    parquet, meta = gl._paths(data_dir, demo_league_config().season)
    parquet.parent.mkdir(parents=True, exist_ok=True)
    pd.DataFrame([{"nba_id": 1, "game_date": date(2026, 10, 22), "min": 48.0}]).to_parquet(parquet)
    meta.write_text('{"season": "2026-27", "fetched_at": "x", "rows": 1, "max_game_date": "2026-10-22"}')
    after = _trends(client, sid)
    assert after == before


def test_trends_without_logs(client, monkeypatch):
    monkeypatch.setattr(service.gl, "today_for_games", lambda: date(2026, 9, 1))
    body = _trends(client, _session(client))
    assert body["series"] == [] and body["dates"] == []
    assert body["reason"] == "no game logs stored yet"


def test_unknown_session_is_404(client):
    assert client.get("/api/sessions/nope/season/trends").status_code == 404
