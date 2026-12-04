"""Link / sync / season endpoints with the ESPN fetchers replaced by in-memory fakes."""

from __future__ import annotations

import math
from dataclasses import replace

import pandas as pd
import pytest

from app.draft.events import EventType
from app.sources.espn_league import (
    EspnLeague,
    EspnMatchup,
    EspnMatchupSide,
    EspnRosterEntry,
    EspnSettings,
    EspnStatLine,
    EspnTeam,
    EspnTransaction,
    EspnTransactionItem,
    LeagueAccessError,
)

LEAGUE_ID = 1000000001
ESPN_BASE_ID = 100000


def espn_id_of(player_id: str) -> int:
    return ESPN_BASE_ID + int(player_id.split(":")[1])


def demo(n: int) -> str:
    return f"demo:{n:04d}"


def make_settings(**over) -> EspnSettings:
    base = dict(
        name="Fake League",
        scoring_type="H2H_CATEGORY",
        stat_ids=(0, 1, 2, 3, 6, 11, 17, 19, 20),
        lineup_slot_counts={0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 11: 3, 12: 3, 13: 1},
        position_limits={5: 4},
        lineup_lock_type="WEEKLY",
        matchup_period_count=19,
        playoff_team_count=4,
        current_matchup_period=1,
        scoring_period_id=1,
    )
    base.update(over)
    return EspnSettings(**base)


def make_team(
    team_id: int, owner: str, player_ids: list[str], names: dict[str, str], ir: str | None = None
) -> EspnTeam:
    roster = tuple(
        EspnRosterEntry(espn_id_of(p), names.get(p, p), 13 if p == ir else 11, "ACTIVE", "DRAFT", None)
        for p in player_ids
    )
    return EspnTeam(team_id, f"T{team_id}", f"Team {team_id}", (f"{{o{team_id}}}",), owner, roster, 0, 0, 0, None, None)


def make_league(teams: list[EspnTeam], fetched_at: str, transactions=(), matchups=(), settings=None) -> EspnLeague:
    return EspnLeague(
        LEAGUE_ID, 2027, settings or make_settings(), tuple(teams), tuple(matchups), tuple(transactions), fetched_at
    )


def pair(matchup_id: int, period: int, home: int, away: int | None, home_stats=None, away_stats=None) -> EspnMatchup:
    def side(tid, stats):
        return EspnMatchupSide(tid, {k: EspnStatLine(v, r) for k, (v, r) in (stats or {}).items()})

    return EspnMatchup(
        matchup_id, period, side(home, home_stats), None if away is None else side(away, away_stats), "UNDECIDED"
    )


@pytest.fixture
def complete_session(client):
    """Demo league trimmed to 3 managers x 4 roster spots, fully drafted."""
    from app.league.config import demo_league_config

    cfg = demo_league_config(user_pick=1, n_managers=3).model_copy(
        update={"starting_slots": ["G", "F", "UTIL"], "bench_slots": 1, "ir_slots": 1}
    )
    r = client.post("/api/sessions", json={"league": cfg.model_dump(mode="json")})
    sid = r.json()["id"]
    ctx = client.app.state.ctx
    snap = ctx.registry.get(ctx.registry.default_id())
    # give every demo player an ESPN id so the fake league can reference them
    patched = replace(snap, players=tuple(replace(p, espn_id=espn_id_of(p.player_id)) for p in snap.players))
    ctx.registry.register(patched)
    st = client.get(f"/api/sessions/{sid}/state").json()
    pid = 1
    while st["current_pick"] is not None:
        cp = st["current_pick"]
        st = client.post(
            f"/api/sessions/{sid}/events",
            json={
                "type": "pick_committed",
                "payload": {"player_id": demo(pid), "overall": cp["overall"], "manager_id": cp["manager_id"]},
            },
        ).json()["state"]
        pid += 1
    assert st["is_complete"]
    return sid


def league_from_state(
    client, sid, fetched_at="2026-10-19T04:00:00+00:00", add=None, drop=None, matchups=(), transactions=()
):
    st = client.get(f"/api/sessions/{sid}/state").json()
    ctx = client.app.state.ctx
    snap = ctx.registry.get(ctx.registry.default_id())
    names = {p.player_id: p.name for p in snap.players}
    teams = []
    for i, m in enumerate(st["league"]["managers"], start=1):
        roster = list(st["current_rosters"][m["id"]])
        if add and add[0] == m["id"]:
            roster.append(add[1])
        if drop and drop[0] == m["id"]:
            roster.remove(drop[1])
        teams.append(make_team(i, f"Owner {i}", roster, names, ir=roster[-1] if i == 2 else None))
    return make_league(teams, fetched_at, transactions=transactions, matchups=matchups)


def raw_from_league(league: EspnLeague) -> dict:
    """ESPN-shaped JSON for the fake league so the cached payload re-parses after a restart."""
    s = league.settings
    return {
        "id": league.league_id,
        "seasonId": league.season_id,
        "scoringPeriodId": s.scoring_period_id,
        "status": {"currentMatchupPeriod": s.current_matchup_period},
        "settings": {
            "name": s.name,
            "scoringSettings": {"scoringType": s.scoring_type, "scoringItems": [{"statId": i} for i in s.stat_ids]},
            "rosterSettings": {
                "lineupSlotCounts": {str(k): v for k, v in s.lineup_slot_counts.items()},
                "positionLimits": {str(k): v for k, v in s.position_limits.items()},
                "lineupLocktimeType": s.lineup_lock_type,
            },
            "scheduleSettings": {
                "matchupPeriodCount": s.matchup_period_count,
                "playoffTeamCount": s.playoff_team_count,
            },
        },
        "members": [
            {"id": t.owner_ids[0], "firstName": t.owner_name.split()[0], "lastName": " ".join(t.owner_name.split()[1:])}
            for t in league.teams
        ],
        "teams": [
            {
                "id": t.team_id,
                "abbrev": t.abbrev,
                "name": t.name,
                "owners": list(t.owner_ids),
                "primaryOwner": t.owner_ids[0],
                "record": {"overall": {"wins": t.wins, "losses": t.losses, "ties": t.ties}},
                "roster": {
                    "entries": [
                        {
                            "playerId": e.espn_player_id,
                            "lineupSlotId": e.lineup_slot_id,
                            "injuryStatus": e.injury_status,
                            "acquisitionType": e.acquisition_type,
                            "playerPoolEntry": {"player": {"id": e.espn_player_id, "fullName": e.name}},
                        }
                        for e in t.roster
                    ]
                },
            }
            for t in league.teams
        ],
        "schedule": [
            {
                "id": m.matchup_id,
                "matchupPeriodId": m.period,
                "winner": m.winner,
                "home": {
                    "teamId": m.home.team_id,
                    "cumulativeScore": {
                        "scoreByStat": {
                            str(k): {"score": v.score, "result": v.result} for k, v in m.home.by_stat.items()
                        }
                    },
                },
                **(
                    {
                        "away": {
                            "teamId": m.away.team_id,
                            "cumulativeScore": {
                                "scoreByStat": {
                                    str(k): {"score": v.score, "result": v.result} for k, v in m.away.by_stat.items()
                                }
                            },
                        }
                    }
                    if m.away
                    else {}
                ),
            }
            for m in league.matchups
        ],
        "transactions": [
            {
                "id": tx.transaction_id,
                "type": tx.kind,
                "status": tx.status,
                "teamId": tx.team_id,
                "proposedDate": 1792286818992,
                "scoringPeriodId": tx.scoring_period_id,
                "items": [
                    {
                        "type": it.kind,
                        "playerId": it.espn_player_id,
                        "fromTeamId": it.from_team_id,
                        "toTeamId": it.to_team_id,
                    }
                    for it in tx.items
                ],
            }
            for tx in league.transactions
        ],
    }


def install_fakes(client, league: EspnLeague | Exception, players: pd.DataFrame | Exception | None = None):
    ctx = client.app.state.ctx
    calls = {"league": 0, "players": 0}

    def fake_league(league_id: int, season_id: int):
        calls["league"] += 1
        if isinstance(league, Exception):
            raise league
        assert league_id == LEAGUE_ID and season_id == 2027
        return league, raw_from_league(league)

    def fake_players(season_id: int) -> pd.DataFrame:
        calls["players"] += 1
        if isinstance(players, Exception):
            raise players
        return (
            players
            if players is not None
            else pd.DataFrame(columns=["espn_id", "injury_status", "percent_owned", "team", "fetched_at"])
        )

    ctx.espn_fetch_league = fake_league
    ctx.espn_fetch_players = fake_players
    return calls


def link(client, sid):
    preview = client.post(f"/api/sessions/{sid}/espn/link", json={"league_id": LEAGUE_ID}).json()
    mapping = {m["manager_id"]: m["team_id"] for m in preview["mapping"]}
    r = client.post(f"/api/sessions/{sid}/espn/link/apply", json={"league_id": LEAGUE_ID, "mapping": mapping})
    assert r.status_code == 200, r.text
    return mapping


# --- link ---------------------------------------------------------------------------------------


def test_link_preview_maps_teams(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid))
    r = client.post(f"/api/sessions/{sid}/espn/link", json={"league_id": LEAGUE_ID})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["league_name"] == "Fake League"
    assert {m["manager_id"]: m["team_id"] for m in body["mapping"]} == {"m01": 1, "m02": 2, "m03": 3}
    assert all(m["confidence"] == "high" for m in body["mapping"])
    assert body["unmatched_managers"] == [] and body["unmatched_teams"] == []
    assert any(
        "starting slots" in w for w in body["settings_warnings"]
    )  # fake league has a full lineup, the session 3 slots
    assert len(body["teams"]) == 3 and body["teams"][1]["n_players"] == 4
    # the preview writes nothing
    assert client.get(f"/api/sessions/{sid}/state").json()["league"]["espn_league_id"] is None


def test_link_rejects_bad_league_id(client, complete_session):
    r = client.post(f"/api/sessions/{complete_session}/espn/link", json={"league_id": 0})
    assert r.status_code == 422


def test_link_apply_sets_fields(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid))
    mapping = link(client, sid)
    league = client.get(f"/api/sessions/{sid}/state").json()["league"]
    assert league["espn_league_id"] == LEAGUE_ID and league["espn_team_ids"] == mapping
    assert league["espn_linked_at"] is not None


# --- sync ---------------------------------------------------------------------------------------


def test_sync_not_linked_409(client, complete_session):
    install_fakes(client, league_from_state(client, complete_session))
    r = client.post(f"/api/sessions/{complete_session}/espn/sync", json={})
    assert r.status_code == 409 and r.json()["code"] == "not_linked"


def test_sync_private_league_409(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid))
    link(client, sid)
    install_fakes(client, LeagueAccessError("private"))
    r = client.post(f"/api/sessions/{sid}/espn/sync", json={})
    assert r.status_code == 409 and r.json()["code"] == "league_private"
    assert "Viewable to Public" in r.json()["message"] and "cookie" not in r.json()["message"].lower()


def test_sync_applies_roster_changes_and_is_idempotent(client, complete_session, tmp_path):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid))
    link(client, sid)
    before = client.get(f"/api/sessions/{sid}/state").json()
    dropped = before["current_rosters"]["m02"][0]
    live = pd.DataFrame(
        {
            "espn_id": [espn_id_of(demo(500))],
            "injury_status": ["OUT"],
            "percent_owned": [12.5],
            "team": ["BOS"],
            "fetched_at": ["2026-10-19T04:00:00+00:00"],
        }
    )
    tx = EspnTransaction(
        "tx-1",
        "FREEAGENT",
        "EXECUTED",
        2,
        "2026-10-19T03:00:00+00:00",
        1,
        (
            EspnTransactionItem("ADD", espn_id_of(demo(500)), 0, 2),
            EspnTransactionItem("DROP", espn_id_of(dropped), 2, 0),
        ),
    )
    calls = install_fakes(
        client, league_from_state(client, sid, add=("m02", demo(500)), drop=("m02", dropped), transactions=(tx,)), live
    )
    r = client.post(f"/api/sessions/{sid}/espn/sync", json={"expected_revision": before["last_seq"]})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["summary"] == "ESPN sync: 1 adds, 1 drops across 1 teams; 0 unknown players"
    assert body["changes"] == [
        {
            "manager_id": "m02",
            "team_id": 2,
            "added": [demo(500)],
            "dropped": [dropped],
            "source_refs": ["espn:tx-1", "espn:tx-1"],
        }
    ]
    assert demo(500) in body["state"]["current_rosters"]["m02"] and dropped not in body["state"]["owned_player_ids"]
    assert body["state"]["last_seq"] == before["last_seq"] + 1
    assert body["ids"]["draft_revision"] == body["state"]["last_seq"]
    assert calls == {"league": 1, "players": 1}
    ctx = client.app.state.ctx
    rec = ctx.store.get_sync(sid)
    assert (
        rec["league_id"] == LEAGUE_ID
        and rec["fetched_at"] == "2026-10-19T04:00:00+00:00"
        and rec["summary"] == body["summary"]
    )
    assert (ctx.settings.live_dir / str(LEAGUE_ID) / "players.parquet").exists()
    assert ctx.live_status(LEAGUE_ID).iloc[0]["injury_status"] == "OUT"
    # second sync with the same ESPN state: no events, cache refreshed
    install_fakes(client, league_from_state(client, sid, fetched_at="2026-10-19T05:00:00+00:00"))
    r2 = client.post(f"/api/sessions/{sid}/espn/sync", json={})
    assert r2.status_code == 200 and r2.json()["changes"] == []
    assert r2.json()["state"]["last_seq"] == body["state"]["last_seq"]
    assert ctx.store.get_sync(sid)["fetched_at"] == "2026-10-19T05:00:00+00:00"


def test_sync_conflict_on_stale_revision(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid))
    link(client, sid)
    install_fakes(client, league_from_state(client, sid, add=("m03", demo(501))))
    r = client.post(f"/api/sessions/{sid}/espn/sync", json={"expected_revision": 1})
    assert r.status_code == 409 and r.json()["code"] == "revision_conflict"
    assert demo(501) not in client.get(f"/api/sessions/{sid}/state").json()["owned_player_ids"]


def test_sync_players_feed_failure_is_a_warning(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid))
    link(client, sid)
    install_fakes(
        client, league_from_state(client, sid, fetched_at="2026-10-19T06:00:00+00:00"), RuntimeError("espn down")
    )
    r = client.post(f"/api/sessions/{sid}/espn/sync", json={})
    assert r.status_code == 200 and any("player status" in w for w in r.json()["warnings"])


# --- season read endpoints ----------------------------------------------------------------------


def stats(pts, reb, fgm, fga, ftm, fta, res_pts, res_reb):
    return {
        0: (pts, res_pts),
        6: (reb, res_reb),
        13: (fgm, None),
        14: (fga, None),
        15: (ftm, None),
        16: (fta, None),
        3: (40, "TIE"),
        2: (8, "TIE"),
        1: (4, "TIE"),
        17: (15, "TIE"),
        11: (20, "TIE"),
        19: (fgm / fga, "WIN"),
        20: (ftm / fta, "LOSS"),
    }


def week1(user_home=True):
    """Period 1: team 1 (user) vs team 2, team 3 on a bye."""
    a, b = (1, 2) if user_home else (2, 1)
    return (
        pair(
            1,
            1,
            a,
            b,
            stats(400, 150, 150, 300, 80, 100, "WIN", "LOSS"),
            stats(380, 160, 140, 300, 90, 100, "LOSS", "WIN"),
        ),
        pair(2, 1, 3, None),
        pair(3, 2, 2, 3),
        pair(4, 2, 1, None),
    )


def linked_and_synced(client, sid, matchups):
    install_fakes(client, league_from_state(client, sid, matchups=matchups))
    link(client, sid)
    r = client.post(f"/api/sessions/{sid}/espn/sync", json={})
    assert r.status_code == 200, r.text
    return r.json()


def test_overview_unlinked_still_returns_power(client, complete_session):
    r = client.get(f"/api/sessions/{complete_session}/season/overview")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["linked"] is False and body["matchups"] == [] and body["user_matchup"] is None
    assert [p["rank"] for p in body["power"]] == [1, 2, 3]
    assert body["ids"]["snapshot_id"] and body["synced_at"] is None


def test_overview_linked_has_matchups_and_user_matchup(client, complete_session):
    sid = complete_session
    linked_and_synced(client, sid, week1())
    r = client.get(f"/api/sessions/{sid}/season/overview")
    assert r.status_code == 200, r.text
    body = r.json()
    assert (
        body["linked"] is True
        and body["league_name"] == "Fake League"
        and body["synced_at"] == "2026-10-19T04:00:00+00:00"
    )
    assert body["current_period"] == 1
    assert len(body["matchups"]) == 2
    um = body["user_matchup"]
    assert um["home_manager_id"] == "m01" and um["away_manager_id"] == "m02"
    odds = um["odds"]
    assert abs(odds["p_win_a"] + odds["p_tie"] + odds["p_win_b"] - 1) < 1e-9
    assert set(odds["cat_p_a"]) == {c["key"] for c in body["league_categories"]}
    bye = next(m for m in body["matchups"] if m["away_manager_id"] is None)
    assert bye["home_manager_id"] == "m03" and bye["odds"] is None
    assert body["movement"] == {}  # first sync: nothing to compare with
    assert body["power"][0]["rank"] == 1 and len(body["power"]) == 3
    # a period selector re-pairs from ESPN's schedule
    r2 = client.get(f"/api/sessions/{sid}/season/overview", params={"period": 2})
    um2 = r2.json()["user_matchup"]
    assert um2["home_manager_id"] == "m01" and um2["away_manager_id"] is None


def test_overview_user_bye(client, complete_session):
    sid = complete_session
    linked_and_synced(client, sid, (pair(1, 1, 2, 3), pair(2, 1, 1, None)))
    body = client.get(f"/api/sessions/{sid}/season/overview").json()
    assert body["user_matchup"]["away_manager_id"] is None and body["user_matchup"]["odds"] is None
    other = next(m for m in body["matchups"] if m["away_manager_id"] is not None)
    assert other["odds"]["manager_a"] == "m02" and other["odds"]["manager_b"] == "m03"


def test_overview_movement_after_second_sync(client, complete_session):
    sid = complete_session
    linked_and_synced(client, sid, week1())
    st = client.get(f"/api/sessions/{sid}/state").json()
    weakest = client.get(f"/api/sessions/{sid}/season/overview").json()["power"][-1]["manager_id"]
    # the weakest team adds the best free agent and drops its worst player
    fa = client.get(f"/api/sessions/{sid}/season/free-agents", params={"limit": 1}).json()["items"][0]["player"][
        "player_id"
    ]
    drop = st["current_rosters"][weakest][-1]
    install_fakes(
        client,
        league_from_state(
            client,
            sid,
            fetched_at="2026-10-20T04:00:00+00:00",
            add=(weakest, fa),
            drop=(weakest, drop),
            matchups=week1(),
        ),
    )
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    body = client.get(f"/api/sessions/{sid}/season/overview").json()
    assert set(body["movement"]) == {"m01", "m02", "m03"}
    assert sum(body["movement"].values()) == 0


def test_matchup_endpoint(client, complete_session):
    sid = complete_session
    linked_and_synced(client, sid, week1())
    r = client.get(f"/api/sessions/{sid}/season/matchup", params={"period": 1, "team_a": "m02", "team_b": "m03"})
    assert r.status_code == 200, r.text
    assert r.json()["odds"]["manager_a"] == "m02" and r.json()["ids"]["draft_revision"] > 0
    assert (
        client.get(
            f"/api/sessions/{sid}/season/matchup", params={"period": 1, "team_a": "m02", "team_b": "zz"}
        ).status_code
        == 422
    )


def test_free_agents_endpoint_excludes_owned(client, complete_session):
    sid = complete_session
    linked_and_synced(client, sid, week1())
    st = client.get(f"/api/sessions/{sid}/state").json()
    r = client.get(f"/api/sessions/{sid}/season/free-agents", params={"limit": 15})
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["items"]) == 15 and body["synced_at"] == "2026-10-19T04:00:00+00:00"
    ids = {it["player"]["player_id"] for it in body["items"]}
    assert not ids & set(st["owned_player_ids"])
    first = body["items"][0]
    assert first["best_drop"]["player_id"] in st["current_rosters"]["m01"]
    assert (
        first["player"]["name"]
        and "z" in first
        and first["swap_delta"] == pytest.approx(first["score"] - first["drop_value"], abs=1e-6)
    )
    q = client.get(f"/api/sessions/{sid}/season/free-agents", params={"q": first["player"]["name"].split()[-1]}).json()
    assert any(it["player"]["player_id"] == first["player"]["player_id"] for it in q["items"])


def test_free_agents_carry_ovr_and_preseason(client, complete_session):
    from app.engine.rating import TIERS

    sid = complete_session
    linked_and_synced(client, sid, week1())
    items = client.get(f"/api/sessions/{sid}/season/free-agents", params={"limit": 15}).json()["items"]
    tiers = {name for _, name in TIERS}
    assert items
    for it in items:
        p = it["player"]
        assert 40 <= p["ovr"] <= 99 and p["tier"] in tiers
        assert isinstance(p["ovr_preseason"], int) and 40 <= p["ovr_preseason"] <= 99


def test_ovr_preseason_none_when_missing():
    from types import SimpleNamespace

    from app.demo.generate import generate_demo_snapshot
    from app.league.config import demo_league_config
    from app.recommend.service import player_view

    snap, pre = generate_demo_snapshot(n_players=80), generate_demo_snapshot(n_players=60)
    state = SimpleNamespace(league=demo_league_config(), picks={})
    i = 70
    assert snap.players[i].player_id not in pre.index
    view = player_view(snap, i, state, preseason=pre)
    assert view.ovr is not None and view.tier is not None and view.ovr_preseason is None
    assert player_view(snap, 0, state, preseason=pre).ovr_preseason is not None
    bare = player_view(snap, 0)
    assert bare.ovr is None and bare.tier is None and bare.ovr_preseason is None


def test_free_agents_endpoint_returns_drop_z_on_the_add_scale(client, complete_session):
    sid = complete_session
    linked_and_synced(client, sid, week1())
    body = client.get(f"/api/sessions/{sid}/season/free-agents", params={"limit": 15}).json()
    keys = set(body["items"][0]["z"])
    assert any(it["best_drop"] is not None for it in body["items"])
    for it in body["items"]:
        if it["best_drop"] is None:
            assert it["drop_z"] is None
            continue
        assert set(it["drop_z"]) == keys
        assert all(isinstance(v, float) and math.isfinite(v) for v in it["drop_z"].values())


def test_results_endpoint_from_cached_payload(client, complete_session):
    sid = complete_session
    linked_and_synced(client, sid, week1())
    r = client.get(f"/api/sessions/{sid}/season/results", params={"period": 1})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["period"] == 1 and len(body["results"]) == 2
    game = next(x for x in body["results"] if x["away"] is not None)
    assert (
        game["home"]["manager_id"] == "m01"
        and game["home"]["values"]["PTS"] == 400
        and game["home"]["results"]["PTS"] == "WIN"
    )
    assert game["home"]["values"]["FG_PCT"] == pytest.approx(0.5)
    assert game["home"]["cats_won"] == game["away"]["cats_won"]
    assert len(body["projected"]) == 2 and body["projected"][0]["period"] == 1
    # the parsed league survives a process restart through the cached raw payload
    ctx = client.app.state.ctx
    ctx.leagues.clear()
    assert client.get(f"/api/sessions/{sid}/season/results", params={"period": 1}).status_code == 200


def test_results_unlinked_409(client, complete_session):
    r = client.get(f"/api/sessions/{complete_session}/season/results", params={"period": 1})
    assert r.status_code == 409 and r.json()["code"] == "not_linked"


# --- CLI ------------------------------------------------------------------------------------------


def test_cli_link_and_sync(client, complete_session, monkeypatch, capsys):
    from app import cli

    sid = complete_session
    install_fakes(client, league_from_state(client, sid, matchups=week1()))
    ctx = client.app.state.ctx
    monkeypatch.setattr(cli, "build_context", lambda _settings: ctx)
    assert cli.main(["espn-link", sid, str(LEAGUE_ID)]) == 0
    out = capsys.readouterr().out
    assert "m01" in out and "Team 1" in out and "preview only" in out
    assert client.get(f"/api/sessions/{sid}/state").json()["league"]["espn_league_id"] is None
    assert cli.main(["espn-link", sid, str(LEAGUE_ID), "--apply", "--map", "m01=1"]) == 0
    assert client.get(f"/api/sessions/{sid}/state").json()["league"]["espn_league_id"] == LEAGUE_ID
    assert cli.main(["espn-sync", sid]) == 0
    assert "ESPN sync:" in capsys.readouterr().out
    assert cli.main(["season", sid]) == 0
    out = capsys.readouterr().out
    assert "period 1" in out and "m01" in out or "Team 1" in out



def test_cli_sync_with_game_logs_refreshes_logs_and_reports_failure(client, complete_session, monkeypatch, capsys):
    """The nightly job runs `espn-sync --game-logs`: one command, and a log failure must not hide behind exit 0."""
    from app import cli
    from app.api import schemas as S
    from app.season import service as season

    sid = complete_session
    install_fakes(client, league_from_state(client, sid, matchups=week1()))
    link(client, sid)
    ctx = client.app.state.ctx
    monkeypatch.setattr(cli, "build_context", lambda _settings: ctx)
    calls: list[str] = []

    def fake_logs(_ctx, session_id):
        calls.append(session_id)
        return S.GameLogsView(season="2026-27", fetched_at="2026-11-20T07:00:00+00:00", rows=12, max_game_date="2026-11-19")

    monkeypatch.setattr(season, "refresh_game_logs", fake_logs)
    assert cli.main(["espn-sync", sid, "--game-logs"]) == 0
    out = capsys.readouterr().out
    assert calls == [sid]
    assert "ESPN sync:" in out and "game logs: 12 rows through 2026-11-19" in out

    def failing_logs(_ctx, _session_id):
        raise season.SeasonError(502, "provider_unavailable", "could not fetch NBA game logs: timeout")

    monkeypatch.setattr(season, "refresh_game_logs", failing_logs)
    assert cli.main(["espn-sync", sid, "--game-logs"]) == 1
    out = capsys.readouterr().out
    assert "ESPN sync:" in out and "game logs not refreshed" in out and "timeout" in out

    calls.clear()
    monkeypatch.setattr(season, "refresh_game_logs", fake_logs)
    assert cli.main(["espn-sync", sid]) == 0
    assert calls == []

def test_sync_race_is_rejected_not_double_applied(client, complete_session):
    """A plan built from one state must not be applied over a state that moved on (auto-refresh vs manual)."""
    sid = complete_session
    install_fakes(client, league_from_state(client, sid))
    link(client, sid)
    st = client.get(f"/api/sessions/{sid}/state").json()
    victim = st["current_rosters"]["m03"][0]
    league = league_from_state(
        client, sid, fetched_at="2026-10-19T07:00:00+00:00", add=("m03", demo(600)), drop=("m03", victim)
    )
    ctx = client.app.state.ctx
    calls = {"n": 0}

    def racing_fetch(league_id, season_id):
        calls["n"] += 1
        if calls["n"] == 1:  # another sync lands while this one is talking to ESPN
            ctx.store.append(
                sid,
                EventType.roster_changed,
                {
                    "moves": [
                        {"manager_id": "m03", "added": [demo(600)], "dropped": [victim], "source_ref": "espn:other"}
                    ]
                },
                source="espn",
            )
        return league, raw_from_league(league)

    ctx.espn_fetch_league = racing_fetch
    r = client.post(f"/api/sessions/{sid}/espn/sync", json={})
    assert r.status_code == 409 and r.json()["code"] == "revision_conflict"
    after = client.get(f"/api/sessions/{sid}/state").json()
    assert after["current_rosters"]["m03"].count(demo(600)) == 1
    # the retry sees the already-applied state: nothing to do
    r2 = client.post(f"/api/sessions/{sid}/espn/sync", json={})
    assert r2.status_code == 200 and r2.json()["changes"] == []


def test_overview_movement_survives_a_no_change_sync(client, complete_session):
    sid = complete_session
    linked_and_synced(client, sid, week1())
    st = client.get(f"/api/sessions/{sid}/state").json()
    weakest = client.get(f"/api/sessions/{sid}/season/overview").json()["power"][-1]["manager_id"]
    fa = client.get(f"/api/sessions/{sid}/season/free-agents", params={"limit": 1}).json()["items"][0]["player"][
        "player_id"
    ]
    install_fakes(
        client,
        league_from_state(
            client,
            sid,
            fetched_at="2026-10-20T04:00:00+00:00",
            add=(weakest, fa),
            drop=(weakest, st["current_rosters"][weakest][-1]),
            matchups=week1(),
        ),
    )
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    moved = client.get(f"/api/sessions/{sid}/season/overview").json()["movement"]
    install_fakes(client, league_from_state(client, sid, fetched_at="2026-10-20T05:00:00+00:00", matchups=week1()))
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    assert client.get(f"/api/sessions/{sid}/season/overview").json()["movement"] == moved


# --- predictions log ----------------------------------------------------------------------------


def decided_week1():
    m = week1()
    return (replace(m[0], winner="HOME"), *m[1:])


def test_prediction_store_roundtrip(tmp_path):
    from app.league.config import demo_league_config
    from app.persistence.store import SessionStore

    store = SessionStore(tmp_path / "p.sqlite")
    sid = store.create_session(demo_league_config(), name="p")
    assert store.predictions(sid) == []
    rec = {
        "period": 1,
        "home_manager_id": "m01",
        "away_manager_id": "m02",
        "predicted_winner": "m01",
        "p_winner": 0.7,
        "locked": False,
    }
    store.upsert_prediction(sid, 1, "m01", rec)
    store.upsert_prediction(sid, 1, "m01", {**rec, "p_winner": 0.8})
    store.upsert_prediction(sid, 2, "m01", {**rec, "period": 2})
    rows = store.predictions(sid)
    assert [r["period"] for r in rows] == [1, 2] and rows[0]["p_winner"] == 0.8
    store.delete_session(sid)
    assert store.predictions(sid) == []


def test_predictions_recorded_on_sync_and_locked_once_the_week_starts(client, complete_session, monkeypatch):
    from datetime import date

    from app.season import service as season

    sid = complete_session
    monkeypatch.setattr(season, "_today", lambda: date(2026, 10, 19))  # before period 1 starts
    linked_and_synced(client, sid, week1())
    r = client.get(f"/api/sessions/{sid}/season/predictions")
    assert r.status_code == 200, r.text
    body = r.json()
    row = next(p for p in body["predictions"] if p["period"] == 1 and p["home_manager_id"] == "m01")
    assert row["away_manager_id"] == "m02" and row["locked"] is False
    odds = client.get(f"/api/sessions/{sid}/season/overview").json()["user_matchup"]["odds"]
    expected_winner = "m01" if odds["p_win_a"] >= odds["p_win_b"] else "m02"
    assert row["predicted_winner"] == expected_winner and row["actual_winner"] is None and row["correct"] is None
    assert body["summary"]["n_decided"] == 0
    # the overview above rewrote the (still open) row; the frozen copy must match the last pre-week write
    row = next(
        p
        for p in client.get(f"/api/sessions/{sid}/season/predictions").json()["predictions"]
        if p["period"] == 1 and p["home_manager_id"] == "m01"
    )
    # the week starts: the prediction freezes even though rosters change afterwards
    monkeypatch.setattr(season, "_today", lambda: date(2026, 10, 21))
    st = client.get(f"/api/sessions/{sid}/state").json()
    install_fakes(client, league_from_state(client, sid, fetched_at="2026-10-21T04:00:00+00:00", matchups=week1()))
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    locked = next(
        p
        for p in client.get(f"/api/sessions/{sid}/season/predictions").json()["predictions"]
        if p["period"] == 1 and p["home_manager_id"] == "m01"
    )
    assert locked["locked"] is True and locked["p_winner"] == row["p_winner"]
    fa = client.get(f"/api/sessions/{sid}/season/free-agents", params={"limit": 1}).json()["items"][0]["player"][
        "player_id"
    ]
    install_fakes(
        client,
        league_from_state(
            client,
            sid,
            fetched_at="2026-10-22T04:00:00+00:00",
            add=("m02", fa),
            drop=("m02", st["current_rosters"]["m02"][0]),
            matchups=week1(),
        ),
    )
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    again = next(
        p
        for p in client.get(f"/api/sessions/{sid}/season/predictions").json()["predictions"]
        if p["period"] == 1 and p["home_manager_id"] == "m01"
    )
    assert again["p_winner"] == row["p_winner"] and again["predicted_at"] == row["predicted_at"]


def test_predictions_scored_against_espn_results(client, complete_session, monkeypatch):
    from datetime import date

    from app.season import service as season

    sid = complete_session
    monkeypatch.setattr(season, "_today", lambda: date(2026, 10, 19))
    linked_and_synced(client, sid, decided_week1())
    body = client.get(f"/api/sessions/{sid}/season/predictions").json()
    row = next(p for p in body["predictions"] if p["period"] == 1 and p["home_manager_id"] == "m01")
    assert row["actual_winner"] == "m01" and row["correct"] == (row["predicted_winner"] == "m01")
    assert row["actual_cats"] == {"m01": row["actual_cats"]["m01"], "m02": row["actual_cats"]["m02"]}
    s = body["summary"]
    assert s["n_decided"] == 1 and s["n_correct"] == (1 if row["correct"] else 0)
    assert s["hit_rate"] == pytest.approx(s["n_correct"] / 1) and 0 <= s["brier"] <= 1
    bye = next(p for p in body["predictions"] if p["period"] == 1 and p["away_manager_id"] is None)
    assert bye["predicted_winner"] is None and bye["actual_winner"] is None


def test_cached_league_reloads_when_a_newer_payload_was_written(client, complete_session):
    """A CLI sync writes league.json from another process; the app must not keep serving its older copy."""
    from app.season import service as season

    sid = complete_session
    first = league_from_state(client, sid, fetched_at="2026-10-19T04:00:00+00:00", matchups=week1())
    install_fakes(client, first)
    link(client, sid)
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    ctx = client.app.state.ctx
    assert season.cached_league(ctx, LEAGUE_ID, "2026-27").fetched_at == "2026-10-19T04:00:00+00:00"
    # another process syncs later and writes a newer payload to disk
    newer = league_from_state(client, sid, fetched_at="2026-10-23T07:43:00+00:00", matchups=week1())
    path = ctx.settings.live_dir / str(LEAGUE_ID) / "league.json"
    import json as _json

    path.write_text(_json.dumps({"fetched_at": newer.fetched_at, "payload": raw_from_league(newer)}))
    assert season.cached_league(ctx, LEAGUE_ID, "2026-27").fetched_at == "2026-10-23T07:43:00+00:00"
    # and the overview reports the newer sync time even though this process did not run it
    assert client.get(f"/api/sessions/{sid}/season/overview").json()["synced_at"] == "2026-10-23T07:43:00+00:00"


# --- team performers --------------------------------------------------------------------------------


def boxscore_from_state(client, sid, period, scale_by_player=None, games=3):
    """Applied stats for every roster in the session: projection per game x games, scaled per player."""

    from app.engine.categories import PRIM_IDX

    st = client.get(f"/api/sessions/{sid}/state").json()
    ctx = client.app.state.ctx
    snap = ctx.registry.get(ctx.registry.default_id())
    schedule = []
    managers = st["league"]["managers"]
    for i in range(0, len(managers), 2):
        home = managers[i]["id"]
        away = managers[i + 1]["id"] if i + 1 < len(managers) else None
        entry = {"id": i + 1, "matchupPeriodId": period, "winner": "UNDECIDED"}
        for side, mid in (("home", home), ("away", away)):
            if mid is None:
                continue
            entries = []
            for pid in st["current_rosters"][mid]:
                pg = snap.per_game[snap.index[pid]]
                mult = (scale_by_player or {}).get(pid, 1.0)
                g = 0 if mult == 0 else games
                stats = {"42": g, "40": round(pg[PRIM_IDX["MIN"]] * g * mult, 1)}
                for sid_, key in (
                    (0, "PTS"),
                    (6, "REB"),
                    (3, "AST"),
                    (2, "STL"),
                    (1, "BLK"),
                    (11, "TOV"),
                    (17, "FG3M"),
                    (18, "FG3A"),
                    (13, "FGM"),
                    (14, "FGA"),
                    (15, "FTM"),
                    (16, "FTA"),
                ):
                    stats[str(sid_)] = round(pg[PRIM_IDX[key]] * g * mult, 2)
                entries.append(
                    {
                        "playerId": espn_id_of(pid),
                        "lineupSlotId": 0,
                        "playerPoolEntry": {
                            "player": {
                                "id": espn_id_of(pid),
                                "fullName": snap.players[snap.index[pid]].name,
                                "stats": [{"id": "05null", "stats": stats}],
                            }
                        },
                    }
                )
            entry[side] = {"teamId": int(mid[1:]), "rosterForMatchupPeriod": {"entries": entries}}
        schedule.append(entry)
    return {"scoringPeriodId": 1 + 6 * (period - 1), "schedule": schedule}


def install_boxscore(client, payloads_by_period):
    ctx = client.app.state.ctx
    calls = []

    def fake(league_id, season_id, scoring_period_id):
        calls.append(scoring_period_id)
        for period, payload in payloads_by_period.items():
            if payload["scoringPeriodId"] == scoring_period_id:
                return payload
        return {"scoringPeriodId": scoring_period_id, "schedule": []}

    ctx.espn_fetch_boxscore = fake
    return calls


def test_sync_stores_applied_stats_for_the_current_and_previous_period(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid, matchups=week1()))
    link(client, sid)
    st = client.get(f"/api/sessions/{sid}/state").json()
    star = st["current_rosters"]["m01"][0]
    calls = install_boxscore(client, {1: boxscore_from_state(client, sid, 1, {star: 2.0})})
    r = client.post(f"/api/sessions/{sid}/espn/sync", json={})
    assert r.status_code == 200, r.text
    ctx = client.app.state.ctx
    rows = ctx.store.period_player_stats(sid, period=1)
    assert {row["manager_id"] for row in rows} == {"m01", "m02", "m03"}
    mine = next(row for row in rows if row["player_id"] == star)
    assert mine["games"] == 3 and mine["source"] == "espn_boxscore" and mine["stats"]["PTS"] > 0
    assert calls and calls[0] == 1  # current period's first scoring period id


def test_performers_rankings_distinguish_contribution_from_overperformance(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid, matchups=week1()))
    link(client, sid)
    # everyone exactly on projection first: that ordering tells us who the star and the role player are
    install_boxscore(client, {1: boxscore_from_state(client, sid, 1)})
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    flat = client.get(f"/api/sessions/{sid}/season/performers", params={"manager_id": "m01", "period": 1}).json()[
        "contributors"
    ]
    assert all(x["over_expected"] is not None and abs(x["over_expected"]) < 0.05 for x in flat)  # rounding only
    star, dnp, role = flat[0]["player"]["player_id"], flat[1]["player"]["player_id"], flat[-1]["player"]["player_id"]
    # then: the star plays to projection, the weakest player beats his projection (by less than the gap to
    # the star, so the star still leads contribution), and one player does not play
    boost = 1.0 + 0.5 * (flat[0]["contribution"] / flat[-1]["contribution"] - 1.0)
    assert boost > 1.0
    from app.season import service as season

    install_boxscore(client, {1: boxscore_from_state(client, sid, 1, {star: 1.0, role: boost, dnp: 0.0})})
    season.store_period_stats(client.app.state.ctx, sid, 1)
    r = client.get(f"/api/sessions/{sid}/season/performers", params={"manager_id": "m01", "period": 1})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["scope"] == "week" and body["period"] == 1 and body["periods_available"] == [1]
    assert body["baseline"] and "projection" in body["baseline"].lower()
    contrib = body["contributors"]
    over = body["overperformers"]
    assert contrib[0]["player"]["player_id"] == star  # most total production
    assert over[0]["player"]["player_id"] == role and over[0]["over_expected"] > 0  # biggest gain vs projection
    star_row = next(x for x in contrib if x["player"]["player_id"] == star)
    assert abs(star_row["over_expected"]) < 0.5 and star_row["games"] == 3
    assert star_row["actual"]["PTS"] == pytest.approx(star_row["expected"]["PTS"], rel=0.05)
    assert "FGM" in star_row["actual"] and "FGA" in star_row["actual"] and star_row["actual"]["FG_PCT"] is not None
    # the breakdown explains the headline numbers: per-category units sum to the totals, units are published
    keys = [c["key"] for c in body["categories"]]
    assert set(star_row["contribution_by_category"]) == set(keys) and set(star_row["expected_by_category"]) == set(keys)
    assert sum(star_row["contribution_by_category"].values()) == pytest.approx(star_row["contribution"], abs=0.02)
    assert sum(star_row["expected_by_category"].values()) == pytest.approx(star_row["expected_contribution"], abs=0.02)
    assert all(body["unit_sizes"][k] > 0 for k in keys) and 0 < body["benchmark_rates"]["FG_PCT"] < 1
    dnp_row = next(x for x in contrib if x["player"]["player_id"] == dnp)
    assert dnp_row["games"] == 0 and dnp_row["contribution"] == 0 and dnp_row["flags"] == ["no games"]
    assert contrib[-1]["player"]["player_id"] == dnp  # zero production ranks below everyone who played
    assert all(x["games"] >= 1 for x in over)  # players without games are not ranked as over/under performers
    assert all(x["rank"] == i + 1 for i, x in enumerate(contrib))


def test_performers_season_scope_accumulates_periods_and_flags_small_samples(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid, matchups=week1()))
    link(client, sid)
    st = client.get(f"/api/sessions/{sid}/state").json()
    roster = st["current_rosters"]["m01"]
    p1 = boxscore_from_state(client, sid, 1, {roster[0]: 1.0}, games=3)
    p2 = boxscore_from_state(client, sid, 2, {roster[0]: 1.0, roster[-1]: 0.0}, games=1)
    install_boxscore(client, {1: p1, 2: p2})
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    ctx = client.app.state.ctx
    from app.season import service as season

    season.store_period_stats(ctx, sid, 2)  # as the next week's sync would
    body = client.get(f"/api/sessions/{sid}/season/performers", params={"manager_id": "m01"}).json()
    assert body["scope"] == "season" and body["periods_available"] == [1, 2]
    top = next(x for x in body["contributors"] if x["player"]["player_id"] == roster[0])
    assert top["games"] == 4 and top["periods"] == 2
    last = next(x for x in body["contributors"] if x["player"]["player_id"] == roster[-1])
    assert last["games"] == 3 and last["periods"] == 1
    week2 = client.get(f"/api/sessions/{sid}/season/performers", params={"manager_id": "m01", "period": 2}).json()
    assert all("small sample" in x["flags"] for x in week2["overperformers"])
    assert client.get(f"/api/sessions/{sid}/season/performers", params={"manager_id": "zz"}).status_code == 422
    empty = client.get(f"/api/sessions/{sid}/season/performers", params={"manager_id": "m01", "period": 5}).json()
    assert empty["contributors"] == [] and any("no ESPN box scores" in n for n in empty["notes"])


def test_roster_moves_listed_per_period_with_trades_marked(client, complete_session):
    sid = complete_session
    st = client.get(f"/api/sessions/{sid}/state").json()
    a_drop = st["current_rosters"]["m01"][0]
    b_drop = st["current_rosters"]["m02"][0]
    c_drop = st["current_rosters"]["m03"][0]
    ctx = client.app.state.ctx
    # week 1 (Oct 20-25): m03 swaps a player with a free agent
    ctx.store.append(
        sid,
        EventType.roster_changed,
        {
            "moves": [{"manager_id": "m03", "added": [demo(600)], "dropped": [c_drop], "source_ref": "espn:t1"}],
            "effective_at": "2026-10-23T05:24:59+00:00",
        },
        source="espn",
    )
    # week 2 (Oct 26-Nov 1): m01 and m02 trade their first players
    ctx.store.append(
        sid,
        EventType.roster_changed,
        {
            "moves": [
                {"manager_id": "m01", "added": [b_drop], "dropped": [a_drop], "source_ref": "espn:t2"},
                {"manager_id": "m02", "added": [a_drop], "dropped": [b_drop], "source_ref": "espn:t2"},
            ],
            "effective_at": "2026-10-27T03:00:00+00:00",
        },
        source="espn",
    )
    r = client.get(f"/api/sessions/{sid}/season/moves", params={"period": 1})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["period"] == 1 and body["periods_available"] == [1, 2]
    kinds = sorted((m["manager_id"], m["kind"], m["player"]["player_id"], m["trade"]) for m in body["moves"])
    assert kinds == [("m03", "add", demo(600), False), ("m03", "drop", c_drop, False)]
    assert all(m["period"] == 1 and m["effective_at"].startswith("2026-10-23") for m in body["moves"])
    r = client.get(f"/api/sessions/{sid}/season/moves", params={"period": 2})
    body = r.json()
    assert len(body["moves"]) == 4 and all(m["trade"] for m in body["moves"])
    # no period: every move, newest first
    body = client.get(f"/api/sessions/{sid}/season/moves").json()
    assert body["period"] is None and len(body["moves"]) == 6 and body["moves"][0]["period"] == 2


def test_free_agents_carry_actuals_once_game_logs_are_stored(client, complete_session, monkeypatch):
    sid = complete_session
    linked_and_synced(client, sid, week1())
    # before any refresh: no actuals, and the endpoint still answers (no network on the request path)
    body = client.get(f"/api/sessions/{sid}/season/free-agents", params={"limit": 3, "actuals": "week"}).json()
    assert body["actuals"] is None and all(it["actual"] is None for it in body["items"])
    assert client.get(f"/api/sessions/{sid}/season/game-logs").json()["fetched_at"] is None

    import pandas as pd

    from app.sources import nba_stats

    fake = pd.DataFrame(
        [{"nba_id": 1, "name": "Nobody", "game_id": "g1", "game_date": "2026-10-21", "team": "ORL", **{c: 1.0 for c in ("min", "pts", "reb", "ast", "stl", "blk", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "tov")}}]
    )
    monkeypatch.setattr(nba_stats, "fetch_game_logs", lambda season, season_type="Regular Season": fake)
    r = client.post(f"/api/sessions/{sid}/season/game-logs/refresh")
    assert r.status_code == 200, r.text
    assert r.json()["rows"] == 1 and r.json()["fetched_at"]
    meta = client.get(f"/api/sessions/{sid}/season/game-logs").json()
    assert meta["rows"] == 1 and meta["max_game_date"] == "2026-10-21"
    body = client.get(f"/api/sessions/{sid}/season/free-agents", params={"limit": 3, "actuals": "week"}).json()
    assert body["actuals"]["scope"] == "week" and body["actuals"]["fetched_at"] == meta["fetched_at"]
    assert body["actuals"]["window_start"] <= body["actuals"]["window_end"]
    body = client.get(f"/api/sessions/{sid}/season/free-agents", params={"limit": 3, "actuals": "season"}).json()
    assert body["actuals"]["scope"] == "season"


# --- in-season minutes (DEC-34) ---------------------------------------------------------------------

LOG_STATS = ("pts", "reb", "ast", "stl", "blk", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "tov")


def with_nba_ids(client):
    """Give every demo player an NBA id so stored game logs can be matched to the snapshot."""
    ctx = client.app.state.ctx
    snap = ctx.registry.get(ctx.registry.default_id())
    patched = replace(snap, players=tuple(replace(p, nba_id=int(p.player_id.split(":")[1])) for p in snap.players))
    ctx.registry.register(patched)
    return patched


def log_row(nba_id: int, day: str, minutes: float) -> dict:
    return {"nba_id": nba_id, "name": f"P{nba_id}", "game_id": f"g{nba_id}-{day}", "game_date": day, "team": "ORL", "min": minutes, **{c: 1.0 for c in LOG_STATS}}


def store_logs(client, sid, monkeypatch, rows: list[dict]) -> None:
    import pandas as pd

    from app.sources import nba_stats

    monkeypatch.setattr(nba_stats, "fetch_game_logs", lambda season, season_type="Regular Season": pd.DataFrame(rows))
    r = client.post(f"/api/sessions/{sid}/season/game-logs/refresh")
    assert r.status_code == 200, r.text


def set_strategy(client, sid, **changes) -> None:
    strategy = client.get(f"/api/sessions/{sid}/state").json()["strategy"] | changes
    r = client.post(f"/api/sessions/{sid}/events", json={"type": "strategy_changed", "payload": {"strategy": strategy}})
    assert r.status_code == 200, r.text


def test_free_agents_blend_stored_minutes_into_the_projection(client, complete_session, monkeypatch):
    sid = complete_session
    linked_and_synced(client, sid, week1())
    with_nba_ids(client)
    url = f"/api/sessions/{sid}/season/free-agents"
    before = client.get(url, params={"limit": 50}).json()
    assert before["minutes"] is None and all(it["minutes"] is None for it in before["items"])
    target = before["items"][10]
    pid, proj_min = target["player"]["player_id"], target["player"]["per_game"]["MIN"]
    nba_id = int(pid.split(":")[1])
    # double the minutes at his projected per-minute rebounding, so only the role changes (DEC-37 keeps that rate)
    reb = target["player"]["per_game"]["REB"] * 2
    rows = [{**log_row(nba_id, d, proj_min * 2), "reb": reb} for d in ("2026-10-21", "2026-10-23")]
    store_logs(client, sid, monkeypatch, rows)

    # season-to-date actuals: the logs are dated in week 1, so "this week" would depend on today's date
    after = client.get(url, params={"limit": 50, "actuals": "season"}).json()
    assert after["minutes"] == {"blend": True, "k_games": 4.0, "window_games": 10, "overrides": 0, "players_adjusted": 1, "rates_k_games": 8.0, "players_rate_blended": 1}
    row = next(it for it in after["items"] if it["player"]["player_id"] == pid)
    assert row["minutes"]["source"] == "blend" and row["minutes"]["games"] == 2
    assert row["minutes"]["projected"] == pytest.approx(proj_min, abs=1e-3) and row["minutes"]["recent"] == pytest.approx(proj_min * 2)
    assert proj_min < row["minutes"]["used"] < proj_min * 2
    assert row["player"]["per_game"]["MIN"] == pytest.approx(row["minutes"]["used"], abs=1e-3)
    assert row["z"]["REB"] > target["z"]["REB"]  # more minutes, same per-minute rate: more rebounds
    assert all(it["minutes"] is None for it in after["items"] if it["player"]["player_id"] != pid)
    # the session's snapshot is what the ids report; the adjustment is derived, not a new snapshot
    assert after["ids"]["snapshot_id"] == before["ids"]["snapshot_id"]
    # actual lines keep comparing against the preseason projection (DEC-33), not the adjusted one
    assert row["actual"]["per_game"]["MIN"] == pytest.approx(proj_min * 2)
    ov = client.get(f"/api/sessions/{sid}/season/overview").json()
    assert ov["minutes"]["players_adjusted"] == 1


def test_minutes_override_in_the_strategy_wins_and_the_blend_can_be_turned_off(client, complete_session, monkeypatch):
    sid = complete_session
    linked_and_synced(client, sid, week1())
    with_nba_ids(client)
    url = f"/api/sessions/{sid}/season/free-agents"
    target = client.get(url, params={"limit": 50}).json()["items"][3]
    pid = target["player"]["player_id"]
    nba_id = int(pid.split(":")[1])
    store_logs(client, sid, monkeypatch, [log_row(nba_id, "2026-10-21", 40.0), log_row(nba_id, "2026-10-23", 40.0)])

    set_strategy(client, sid, minutes_overrides={pid: 0.0})
    body = client.get(url, params={"limit": 500}).json()
    assert body["minutes"]["overrides"] == 1 and body["minutes"]["players_adjusted"] == 1
    assert all(it["player"]["player_id"] != pid for it in body["items"])  # a player who never plays is the worst add
    row = next(it for it in client.get(url, params={"q": target["player"]["name"]}).json()["items"] if it["player"]["player_id"] == pid)
    assert row["minutes"]["source"] == "override" and row["minutes"]["used"] == 0.0 and row["minutes"]["recent"] == pytest.approx(40.0)
    assert row["player"]["per_game"]["MIN"] == 0.0 and row["player"]["per_game"]["PTS"] == 0.0
    assert row["score"] < body["items"][-1]["score"]

    set_strategy(client, sid, minutes_overrides={}, in_season_minutes=False)
    body = client.get(url, params={"limit": 50}).json()
    assert body["minutes"] is None
    row = next(it for it in body["items"] if it["player"]["player_id"] == pid)
    assert row["minutes"] is None and row["player"]["per_game"]["MIN"] == pytest.approx(target["player"]["per_game"]["MIN"])


def test_strategy_rejects_impossible_minutes_overrides(client, complete_session):
    sid = complete_session
    strategy = client.get(f"/api/sessions/{sid}/state").json()["strategy"] | {"minutes_overrides": {"demo:0001": 60.0}}
    r = client.post(f"/api/sessions/{sid}/events", json={"type": "strategy_changed", "payload": {"strategy": strategy}})
    assert r.status_code in (400, 422), r.text


def test_free_agents_hide_players_without_an_nba_team(client, complete_session):
    import pandas as pd

    sid = complete_session
    url = f"/api/sessions/{sid}/season/free-agents"
    linked_and_synced(client, sid, week1())
    top = client.get(url, params={"limit": 1}).json()["items"][0]["player"]
    feed = pd.DataFrame([{"espn_id": top["espn_id"], "injury_status": "ACTIVE", "percent_owned": 1.0, "team": None, "fetched_at": "2026-10-25T00:00:00+00:00"}])
    install_fakes(client, league_from_state(client, sid, matchups=week1()), players=feed)
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    ids = [it["player"]["player_id"] for it in client.get(url, params={"limit": 500}).json()["items"]]
    assert top["player_id"] not in ids


def test_league_performers_one_row_per_player_with_every_owner_counted(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid, matchups=week1()))
    link(client, sid)
    st = client.get(f"/api/sessions/{sid}/state").json()
    traded = st["current_rosters"]["m01"][0]
    other = st["current_rosters"]["m02"][0]
    p1 = boxscore_from_state(client, sid, 1, games=3)
    install_boxscore(client, {1: p1})
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200  # stores week 1
    # week 2: m01 and m02 trade their first players, so week 2's box scores count them for the new teams
    client.app.state.ctx.store.append(
        sid,
        EventType.roster_changed,
        {
            "moves": [
                {"manager_id": "m01", "added": [other], "dropped": [traded], "source_ref": "espn:t2"},
                {"manager_id": "m02", "added": [traded], "dropped": [other], "source_ref": "espn:t2"},
            ],
            "effective_at": "2026-10-27T03:00:00+00:00",
        },
        source="espn",
    )
    p2 = boxscore_from_state(client, sid, 2, games=2)
    install_boxscore(client, {1: p1, 2: p2})
    from app.season import service as season

    season.store_period_stats(client.app.state.ctx, sid, 2)
    r = client.get(f"/api/sessions/{sid}/season/performers/league")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["scope"] == "season" and body["period"] is None and body["periods_available"] == [1, 2]
    rows = body["rows"]
    pids = [x["player"]["player_id"] for x in rows]
    assert len(pids) == len(set(pids))  # one row per player, however many teams held him
    assert all(x["rank"] == i + 1 for i, x in enumerate(rows))
    assert [x["contribution"] for x in rows] == sorted((x["contribution"] for x in rows), reverse=True)
    row = next(x for x in rows if x["player"]["player_id"] == traded)
    assert row["games"] == 5 and row["periods"] == 2  # 3 for m01 in week 1 + 2 for m02 in week 2
    assert row["owner_id"] == "m02"
    assert [(o["manager_id"], o["periods"], o["games"]) for o in row["owners"]] == [("m01", [1], 3), ("m02", [2], 2)]
    stayed = next(x for x in rows if x["player"]["player_id"] == st["current_rosters"]["m03"][0])
    assert stayed["owner_id"] == "m03" and [(o["manager_id"], o["games"]) for o in stayed["owners"]] == [("m03", 5)]
    # same per-player numbers as the per-team view when a player had one owner
    mine = client.get(f"/api/sessions/{sid}/season/performers", params={"manager_id": "m03"}).json()
    by_pid = {x["player"]["player_id"]: x for x in rows}
    for x in mine["contributors"]:
        assert by_pid[x["player"]["player_id"]]["contribution"] == x["contribution"]
    assert set(body["managers"]) == {"m01", "m02", "m03"} and body["user_manager_id"] in body["managers"]
    week = client.get(f"/api/sessions/{sid}/season/performers/league", params={"period": 2}).json()
    assert week["scope"] == "week" and next(x for x in week["rows"] if x["player"]["player_id"] == traded)["games"] == 2
    empty = client.get(f"/api/sessions/{sid}/season/performers/league", params={"period": 5}).json()
    assert empty["rows"] == [] and any("no ESPN box scores" in n for n in empty["notes"])


def test_performers_and_moves_rate_in_season_with_session_as_preseason(client, complete_session, monkeypatch):
    """DEC-39: performers, league performers and roster moves rate players like every other season page:
    on the in-season snapshot, with the session snapshot as ``ovr_preseason``."""
    from app.engine.rating import ratings
    from app.season import service as season

    sid = complete_session
    install_fakes(client, league_from_state(client, sid, matchups=week1()))
    link(client, sid)
    st = client.get(f"/api/sessions/{sid}/state").json()
    install_boxscore(client, {1: boxscore_from_state(client, sid, 1, games=3)})
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    client.app.state.ctx.store.append(
        sid,
        EventType.roster_changed,
        {
            "moves": [{"manager_id": "m01", "added": [demo(600)], "dropped": [st["current_rosters"]["m01"][0]]}],
            "effective_at": "2026-10-23T05:24:59+00:00",
        },
        source="espn",
    )
    ctx = client.app.state.ctx
    meta, state = season._session(ctx, sid)
    base = season._snapshot(ctx, meta)
    # an in-season snapshot whose values are reversed, so its ratings differ from the session's
    shifted = replace(base, snapshot_id=base.snapshot_id + "-inseason", per_game=base.per_game[::-1].copy())
    real = season.in_season
    monkeypatch.setattr(season, "in_season", lambda c, s, snap: replace(real(c, s, snap), snap=shifted))
    now, pre = ratings(shifted, state.league), ratings(base, state.league)
    assert any(now[p].ovr != pre[p].ovr for p in now)

    def check(views):
        assert views
        for v in views:
            pid = v["player_id"]
            assert (v["ovr"], v["tier"], v["ovr_preseason"]) == (now[pid].ovr, now[pid].tier, pre[pid].ovr)

    team = client.get(f"/api/sessions/{sid}/season/performers", params={"manager_id": "m01"}).json()
    check([x["player"] for x in team["contributors"] + team["overperformers"]])
    league = client.get(f"/api/sessions/{sid}/season/performers/league").json()
    check([x["player"] for x in league["rows"]])
    moves = client.get(f"/api/sessions/{sid}/season/moves").json()
    check([m["player"] for m in moves["moves"]])


def test_performers_mark_who_is_still_on_the_roster(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid, matchups=week1()))
    link(client, sid)
    install_boxscore(client, {1: boxscore_from_state(client, sid, 1)})
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    gone = client.get(f"/api/sessions/{sid}/state").json()["current_rosters"]["m01"][0]
    install_fakes(
        client,
        league_from_state(client, sid, fetched_at="2026-10-19T07:00:00+00:00", drop=("m01", gone), matchups=week1()),
    )
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    body = client.get(f"/api/sessions/{sid}/season/performers", params={"manager_id": "m01"}).json()
    rows = {x["player"]["player_id"]: x["on_roster"] for x in body["contributors"]}
    assert rows[gone] is False  # his week-1 games still count, but he is no longer on the team
    assert sum(1 for v in rows.values() if v) == len(rows) - 1
    assert all(x["on_roster"] == rows[x["player"]["player_id"]] for x in body["overperformers"])


def test_performers_list_rostered_players_without_games_for_the_team(client, complete_session):
    sid = complete_session
    install_fakes(client, league_from_state(client, sid, matchups=week1()))
    link(client, sid)
    install_boxscore(client, {1: boxscore_from_state(client, sid, 1)})
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    # a pickup after week 1's box score: on the roster, no games for this team yet
    install_fakes(
        client,
        league_from_state(client, sid, fetched_at="2026-10-19T07:00:00+00:00", add=("m01", demo(500)), matchups=week1()),
    )
    assert client.post(f"/api/sessions/{sid}/espn/sync", json={}).status_code == 200
    for params in ({"manager_id": "m01"}, {"manager_id": "m01", "period": 1}):
        body = client.get(f"/api/sessions/{sid}/season/performers", params=params).json()
        contrib = body["contributors"]
        new = next(x for x in contrib if x["player"]["player_id"] == demo(500))
        assert new["on_roster"] is True and new["games"] == 0 and new["contribution"] == 0
        assert new["contribution_per_game"] is None and new["over_expected"] is None and "no games" in new["flags"]
        assert new["player"]["ovr"] is not None and new["player"]["tier"]
        assert contrib[-1]["games"] == 0  # players without games sort after everyone who played
        assert all(x["games"] > 0 for x in contrib[: next(i for i, x in enumerate(contrib) if x["games"] == 0)])
        assert all(x["player"]["player_id"] != demo(500) for x in body["overperformers"])
        assert [x["rank"] for x in contrib] == list(range(1, len(contrib) + 1))
