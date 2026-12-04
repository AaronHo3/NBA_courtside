"""Season insight endpoints (DEC-38): compare, alerts, brief, schedule planner, punt finder."""

from __future__ import annotations

from datetime import date

import pytest

from app.season import game_logs as gl
from tests.test_api_season import (  # noqa: F401 - the fixture is used by name
    complete_session,
    linked_and_synced,
    log_row,
    store_logs,
    week1,
    with_nba_ids,
)

TODAY = date(2026, 10, 25)


@pytest.fixture
def season(client, complete_session, monkeypatch):  # noqa: F811 - pytest fixture by name
    monkeypatch.setattr(gl, "today_for_games", lambda: TODAY)
    linked_and_synced(client, complete_session, week1())
    with_nba_ids(client)
    return complete_session


def roster_and_free_agent(client, sid) -> tuple[str, str]:
    state = client.app.state.ctx.store.state(sid)
    mine = state.current_roster(state.league.user_manager_id)[0]
    fa = client.get(f"/api/sessions/{sid}/season/free-agents", params={"limit": 1}).json()["items"][0]["player"][
        "player_id"
    ]
    return mine, fa


def test_compare_two_players_on_the_team_needs(client, season, monkeypatch):
    sid = season
    mine, fa = roster_and_free_agent(client, sid)
    nba = int(fa.split(":")[1])
    store_logs(client, sid, monkeypatch, [log_row(nba, f"2026-10-{d}", 30.0) for d in (21, 22, 23, 24, 25)])
    r = client.get(f"/api/sessions/{sid}/season/compare", params={"a": fa, "b": mine})
    assert r.status_code == 200, r.text
    body = r.json()
    a, b = body["players"]
    assert a["player"]["player_id"] == fa and a["owner_id"] is None
    assert b["owner_id"] == client.app.state.ctx.store.state(sid).league.user_manager_id
    assert body["needs"]["n_teams"] == 3 and set(body["needs"]["ranks"]) == set(body["keys"])
    assert body["delta"] == {k: pytest.approx(a["z"][k] - b["z"][k], abs=2e-3) for k in body["keys"]}
    assert body["need_delta"] == pytest.approx(a["need_value"] - b["need_value"], abs=2e-3)
    assert a["season"]["games"] == 5 and a["last5"]["games"] == 5 and a["rate_games"] == 5
    assert b["season"] is None  # no stored games: missing, not zero
    assert a["player"]["name"] in body["verdict"] or b["player"]["name"] in body["verdict"]


def test_compare_players_carry_ovr(client, season):
    sid = season
    mine, fa = roster_and_free_agent(client, sid)
    body = client.get(f"/api/sessions/{sid}/season/compare", params={"a": fa, "b": mine}).json()
    for entry in body["players"]:
        p = entry["player"]
        assert 40 <= p["ovr"] <= 99 and p["tier"]
        assert isinstance(p["ovr_preseason"], int)


def test_compare_rejects_unknown_and_identical_players(client, season):
    mine, _ = roster_and_free_agent(client, season)
    url = f"/api/sessions/{season}/season/compare"
    assert client.get(url, params={"a": mine, "b": "nope"}).json()["code"] == "unknown_player"
    assert client.get(url, params={"a": mine, "b": mine}).status_code == 422


def test_alerts_report_a_free_agent_back_from_a_long_absence(client, season, monkeypatch):
    sid = season
    mine, fa = roster_and_free_agent(client, sid)
    nba = int(fa.split(":")[1])
    store_logs(client, sid, monkeypatch, [log_row(nba, "2026-10-20", 30.0), log_row(nba, "2026-10-24", 30.0)])
    body = client.get(f"/api/sessions/{sid}/season/alerts").json()
    assert body["today"] == TODAY.isoformat() and body["logs_through"] == "2026-10-24"
    assert body["items"] == [] or all(it["kind"] != "returned" for it in body["items"])  # a 4-day gap is not an absence
    store_logs(client, sid, monkeypatch, [log_row(nba, "2026-10-12", 30.0), log_row(nba, "2026-10-24", 30.0)])
    [item] = [it for it in client.get(f"/api/sessions/{sid}/season/alerts").json()["items"] if it["kind"] == "returned"]
    assert item["player"]["player_id"] == fa and item["owner_id"] is None and not item["mine"]
    assert item["days_out"] == 12 and "free agent" in item["message"]


def test_brief_has_the_week_score_and_short_lines(client, season):
    body = client.get(f"/api/sessions/{season}/season/brief").json()
    assert body["period"] >= 1 and body["slots"] == 3
    assert body["headline"].startswith(f"Week {body['period']}")
    assert body["lines"] and all(isinstance(s, str) for s in body["lines"])
    if body["categories"]:
        won, lost, tied = body["record"]
        assert won + lost + tied == len(body["categories"])


def test_schedule_defaults_to_the_playoff_weeks_and_validates_a_range(client, season):
    url = f"/api/sessions/{season}/season/schedule"
    body = client.get(url).json()
    assert body["label"].startswith("Fantasy playoffs")
    assert [p["period"] for p in body["periods"]] == list(range(body["periods"][0]["period"], 23))
    assert all(len(r["games"]) == len(body["periods"]) for r in body["mine"])
    one = client.get(url, params={"start": 3, "end": 3}).json()
    assert one["label"] == "Week 3" and [p["period"] for p in one["periods"]] == [3]
    assert client.get(url, params={"start": 5, "end": 3}).status_code == 422


def test_punt_finder_scores_a_balanced_plan_and_one_per_category(client, season):
    body = client.get(f"/api/sessions/{season}/season/punt", params={"swaps": 1}).json()
    assert body["scenarios"][0]["punt"] is None
    assert {s["punt"] for s in body["scenarios"][1:]} == set(body["keys"])
    for s in body["scenarios"]:
        assert 0.0 <= s["plan_win_prob"] <= s["win_prob"] + 1e-6 <= 1.0 + 1e-6
        assert len(s["swaps"]) <= 1
        assert s["delta_vs_baseline"] == pytest.approx(s["win_prob"] - body["baseline"]["win_prob"], abs=2e-4)


def test_cli_brief_prints_the_headline_first(client, season, monkeypatch, capsys):
    from app import cli

    monkeypatch.setattr(cli, "build_context", lambda _settings: client.app.state.ctx)
    assert cli.main(["brief", season]) == 0
    lines = capsys.readouterr().out.splitlines()
    assert lines[0].startswith("Week ") and len(lines) >= 2
    assert cli.main(["brief", "no-such-session"]) == 1
    assert "error (no_session)" in capsys.readouterr().out
