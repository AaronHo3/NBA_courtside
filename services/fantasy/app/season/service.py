"""Season workflows shared by the HTTP routes and the CLI: link, sync, overview, free agents, results.

Only ``link_preview`` and ``run_sync`` reach the network (through the fetchers on the context); every
read function works from the stored state, the snapshot and the cached league payload.
"""

from __future__ import annotations

import json
import logging
import os
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx

from app.api import schemas as S
from app.api.deps import AppContext
from app.draft.events import DraftError, DraftState, EventType, now_iso
from app.league.config import espn_season_id
from app.persistence.store import ConflictError
from app.recommend import service as svc
from app.season import game_logs as gl
from app.season.free_agents import free_agents as rank_free_agents
from app.season.link import match_teams
from app.season.live_status import status_overlay, write_live_status
from app.season.minutes import MinutesAdjustment, MinutesBlendConfig, adjust_minutes
from app.season.performers import BASELINE_LABEL, rank_performers, unit_sizes
from app.season.power import matchup_odds, power_rankings
from app.season.rates import DEFAULT_RATES, RateAdjustment, blend_rates
from app.season.results import week_results
from app.season.sync import SyncPlan, plan_sync
from app.season.trends import _CACHE as _TRENDS_CACHE
from app.season.trends import cached_fantasy_trend
from app.season.weeks import calendar_matches_espn, current_period, first_scoring_period_id, period_window, season_start
from app.sources.base import FetchError, SchemaError
from app.sources.espn_league import EspnLeague, LeagueAccessError, parse_boxscore, parse_league, settings_diff

log = logging.getLogger(__name__)

PRIVATE_HELP = (
    "ESPN league {league_id} is private. In ESPN: League > Settings > Basic Settings > "
    "Make League Viewable to Public, then sync again."
)


class SeasonError(Exception):
    def __init__(self, status: int, code: str, message: str, **detail: Any):
        super().__init__(message)
        self.status, self.code, self.message, self.detail = status, code, message, detail


# --- shared helpers -------------------------------------------------------------------------------


def _session(ctx: AppContext, session_id: str) -> tuple[dict[str, Any], DraftState]:
    meta = ctx.store.session_meta(session_id)
    if meta is None:
        raise SeasonError(404, "no_session", f"session {session_id} not found")
    return meta, ctx.store.state(session_id)


def _snapshot(ctx: AppContext, meta: dict[str, Any]):
    sid = meta.get("snapshot_id")
    if sid and ctx.registry.has(sid):
        return ctx.registry.get(sid)
    return ctx.registry.get(ctx.registry.default_id())


def _league_file(ctx: AppContext, league_id: int):
    return ctx.settings.live_dir / str(league_id) / "league.json"


def fetch_league(ctx: AppContext, league_id: int, season: str) -> EspnLeague:
    try:
        league, raw = ctx.espn_fetch_league(league_id, espn_season_id(season))
    except LeagueAccessError as e:
        raise SeasonError(409, "league_private", PRIVATE_HELP.format(league_id=league_id)) from e
    except (httpx.HTTPError, FetchError, SchemaError) as e:
        raise SeasonError(502, "espn_unavailable", f"ESPN did not answer: {e}") from e
    ctx.leagues[league_id] = league
    if raw:
        path = _league_file(ctx, league_id)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps({"fetched_at": league.fetched_at, "payload": raw}))
        os.replace(tmp, path)
    return league


def _file_fetched_at(path) -> str | None:
    """Cheap peek at the fetched_at of the payload on disk (the file starts with that key)."""
    try:
        with path.open() as fh:
            head = fh.read(200)
        return json.loads(head.split(', "payload"')[0] + "}").get("fetched_at")
    except (OSError, ValueError):
        return None


def cached_league(ctx: AppContext, league_id: int, season: str) -> EspnLeague | None:
    """The last synced league. Another process (the CLI, auto-refresh in a second server) may have
    synced since this one did, so the file wins whenever it is newer than the in-memory copy."""
    hit = ctx.leagues.get(league_id)
    path = _league_file(ctx, league_id)
    if not path.exists():
        return hit
    on_disk = _file_fetched_at(path)
    if hit is not None and (on_disk is None or on_disk <= hit.fetched_at):
        return hit
    try:
        doc = json.loads(path.read_text())
        league = parse_league(doc["payload"], league_id, espn_season_id(season), doc["fetched_at"])
    except (OSError, ValueError, KeyError, SchemaError) as e:
        log.warning("cached league payload unreadable: %s", e)
        return hit
    ctx.leagues[league_id] = league
    ctx.invalidate_live_status(league_id)
    return league


def _ir_ids(league: EspnLeague | None, snap) -> frozenset[str]:
    if league is None:
        return frozenset()
    by_espn = {p.espn_id: p.player_id for p in snap.players if p.espn_id}
    return frozenset(
        by_espn.get(e.espn_player_id, f"espn:{e.espn_player_id}") for t in league.teams for e in t.roster if e.on_ir
    )


def _team_to_manager(state: DraftState) -> dict[int, str]:
    return {tid: mid for mid, tid in state.league.espn_team_ids.items()}


@dataclass(frozen=True)
class InSeason:
    """The snapshot season screens rank with: in-season minutes (DEC-34) and per-minute rates (DEC-37)."""

    snap: Any  # adjusted snapshot (the input snapshot itself when nothing changed)
    info: dict[str, MinutesAdjustment]
    meta: S.MinutesMetaView | None
    logs: Any  # stored game logs DataFrame or None
    logs_meta: gl.GameLogsMeta | None
    rates: dict[str, RateAdjustment] | None = None


def in_season(ctx: AppContext, state: DraftState, snap) -> InSeason:
    """Applies the strategy's minutes overrides and, when enabled, the stored game-log minutes blend.
    Reads the stored logs only; never fetches."""
    strategy = state.strategy
    logs, logs_meta = gl.load_game_logs(ctx.settings.data_dir, state.league.season)
    cfg = MinutesBlendConfig()
    adjusted, info = adjust_minutes(snap, logs, strategy.minutes_overrides, cfg, blend=strategy.in_season_minutes)
    rates: dict[str, RateAdjustment] = {}
    if strategy.in_season_minutes and logs is not None:
        adjusted, rates = blend_rates(snap, adjusted, logs, DEFAULT_RATES)
    meta = None
    if info or rates:
        meta = S.MinutesMetaView(
            blend=bool(strategy.in_season_minutes and logs is not None),
            k_games=cfg.k_games,
            window_games=cfg.window_games,
            overrides=sum(1 for a in info.values() if a.source == "override"),
            players_adjusted=len(info),
            rates_k_games=DEFAULT_RATES.k_games if rates else None,
            players_rate_blended=len(rates),
        )
    return InSeason(adjusted, info, meta, logs, logs_meta, rates)


def _minutes_view(a: MinutesAdjustment | None) -> S.MinutesView | None:
    return S.MinutesView(projected=a.projected, recent=a.recent, games=a.games, used=a.used, source=a.source) if a else None


# --- link ----------------------------------------------------------------------------------------


def link_preview(ctx: AppContext, session_id: str, league_id: int, overrides: dict[str, int] | None) -> S.LinkPreview:
    meta, state = _session(ctx, session_id)
    league = fetch_league(ctx, league_id, state.league.season)
    snap = _snapshot(ctx, meta)
    mapping = match_teams(state, league, snap, overrides or None)
    names = {m.id: m.name for m in state.league.managers}
    teams = {t.team_id: t for t in league.teams}
    return S.LinkPreview(
        league_id=league_id,
        league_name=league.settings.name,
        teams=[
            S.EspnTeamView(team_id=t.team_id, name=t.name, owner_name=t.owner_name, n_players=len(t.roster))
            for t in league.teams
        ],
        mapping=[
            S.TeamMatchView(
                manager_id=m.manager_id,
                manager_name=names[m.manager_id],
                team_id=m.team_id,
                team_name=teams[m.team_id].name,
                owner_name=teams[m.team_id].owner_name,
                overlap=round(m.overlap, 3),
                confidence=m.confidence,
            )
            for m in mapping.matches
        ],
        unmatched_managers=list(mapping.unmatched_managers),
        unmatched_teams=list(mapping.unmatched_teams),
        settings_warnings=settings_diff(league.settings, state.league),
        warnings=list(mapping.warnings),
    )


def link_apply(ctx: AppContext, session_id: str, league_id: int, mapping: dict[str, int]) -> S.SessionDetail:
    meta, state = _session(ctx, session_id)
    updated = state.league.model_copy(
        update={"espn_league_id": league_id, "espn_team_ids": dict(mapping), "espn_linked_at": now_iso()}
    )
    try:
        _, new_state, _ = ctx.store.append(
            session_id, EventType.league_updated, {"league": updated.model_dump(mode="json")}, source="espn"
        )
    except (DraftError, ValueError) as e:
        raise SeasonError(422, "invalid_link", str(e)) from e
    meta = ctx.store.session_meta(session_id) or meta
    return S.SessionDetail(meta=S.SessionSummary(**meta), state=svc.state_view(new_state))


# --- sync ----------------------------------------------------------------------------------------


def _refresh_players(ctx: AppContext, league_id: int, season: str, warnings: list[str]) -> None:
    try:
        frame = ctx.espn_fetch_players(espn_season_id(season))
        write_live_status(ctx.settings.live_dir, league_id, frame)
        ctx.invalidate_live_status(league_id)
    except Exception as e:  # noqa: BLE001 - live status is best effort; the sync itself still completes
        log.warning("ESPN player status refresh failed: %s", e)
        warnings.append(f"live player status not refreshed ({e}); using the snapshot's status")


def _apply_plan(ctx: AppContext, session_id: str, plan: SyncPlan, expected: int | None) -> DraftState:
    if not plan.events:
        return ctx.store.state(session_id)
    try:
        return ctx.store.append_batch(session_id, list(plan.events), expected, source="espn")
    except ConflictError as e:
        raise SeasonError(409, "revision_conflict", str(e), expected=e.expected, actual=e.actual) from e
    except DraftError as e:
        raise SeasonError(422, e.code, e.message, **e.detail) from e


def _calendar_warning(season: str, league: EspnLeague, warnings: list[str]) -> None:
    final = league.settings.final_scoring_period
    try:
        ok = final == 0 or calendar_matches_espn(season, final)
    except ValueError:
        ok = False
    if not ok:
        warnings.append(
            f"ESPN's season ends on scoring period {final} but the app's week calendar does not; "
            "matchup-week game counts may be off (see app/season/weeks.py)"
        )


def _no_team_ids(ctx: AppContext, snap, league_id: int | None) -> frozenset[str]:
    status = status_overlay(snap, ctx.live_status(league_id) if league_id else None)
    return frozenset(pid for pid, s in status.items() if (s.get("injury_status") or "").upper() == "NO_TEAM")


def _team_schedule(ctx: AppContext, state: DraftState):
    sched = ctx.get_schedule()
    if sched is None or state.league.lineup_mode != "daily":
        return None
    return ctx.team_schedule()


def _power(ctx: AppContext, snap, state: DraftState, league: EspnLeague | None, seed: int):
    return power_rankings(
        snap,
        state,
        seed,
        _ir_ids(league, snap),
        unavailable=_no_team_ids(ctx, snap, state.league.espn_league_id),
        team_schedule=_team_schedule(ctx, state),
    )


def _power_rows(ctx: AppContext, snap, state: DraftState, league: EspnLeague | None) -> list[dict[str, Any]]:
    return [p.__dict__ for p in _power(ctx, snap, state, league, ctx.settings.default_seed)]


def run_sync(ctx: AppContext, session_id: str, expected_revision: int | None) -> S.SyncResult:
    meta, state = _session(ctx, session_id)
    league_id = state.league.espn_league_id
    if league_id is None or not state.league.espn_team_ids:
        raise SeasonError(409, "not_linked", "link this session to an ESPN league first")
    if expected_revision is not None and expected_revision != state.last_seq:
        raise SeasonError(409, "revision_conflict", "stale revision", expected=expected_revision, actual=state.last_seq)
    league = fetch_league(ctx, league_id, state.league.season)
    snap = _snapshot(ctx, meta)
    plan = plan_sync(state, league, snap, state.league.espn_team_ids)
    # The plan was built from ``state``; apply it only over that exact revision so a sync that
    # landed while we were talking to ESPN (auto-refresh vs. manual, CLI vs. UI) is rejected.
    new_state = _apply_plan(ctx, session_id, plan, state.last_seq)
    warnings = list(plan.warnings) + settings_diff(league.settings, state.league)
    _calendar_warning(state.league.season, league, warnings)
    _refresh_players(ctx, league_id, state.league.season, warnings)
    previous = ctx.store.get_sync(session_id) or {}
    roster_changed = any(t == EventType.roster_changed for t, _, _ in plan.events)
    period_now = league.settings.current_matchup_period or current_period(state.league.season, _today())
    ranked = in_season(ctx, new_state, snap).snap
    pairs_now = _pairs(ctx, ranked, new_state, league, period_now, ctx.settings.default_seed)
    if pairs_now:
        record_predictions(ctx, session_id, new_state, pairs_now, period_now)
    _refresh_period_stats(ctx, session_id, period_now, warnings)
    ctx.store.set_sync(
        session_id,
        {
            "league_id": league_id,
            "fetched_at": league.fetched_at,
            "summary": plan.summary,
            "warnings": warnings,
            "changes": [
                {
                    "manager_id": d.manager_id,
                    "team_id": d.team_id,
                    "added": list(d.added),
                    "dropped": list(d.dropped),
                    "source_refs": list(d.source_refs),
                }
                for d in plan.diffs
            ],
            "power": _power_rows(ctx, ranked, new_state, league),
            # movement arrows compare with the table from the last sync that changed a roster
            "previous_power": previous.get("power") if roster_changed else previous.get("previous_power"),
            "current_period": league.settings.current_matchup_period or None,
        },
    )
    return S.SyncResult(
        ids=svc.response_ids(new_state, snap, ctx.settings.default_seed),
        fetched_at=league.fetched_at,
        summary=plan.summary,
        changes=[
            S.RosterDiffView(
                manager_id=d.manager_id,
                team_id=d.team_id,
                added=list(d.added),
                dropped=list(d.dropped),
                source_refs=list(d.source_refs),
            )
            for d in plan.diffs
        ],
        warnings=warnings,
        unknown_players=[S.UnknownPlayerView(espn_id=e, name=n) for e, n in plan.unknown_players],
        state=svc.state_view(new_state),
    )


# --- applied box scores per matchup period --------------------------------------------------------


def store_period_stats(ctx: AppContext, session_id: str, period: int) -> int:
    """Fetch ESPN's applied box score for ``period`` and store one row per rostered player. Returns rows stored."""
    meta, state = _session(ctx, session_id)
    league_id = state.league.espn_league_id
    if league_id is None or period < 1:
        return 0
    snap = _snapshot(ctx, meta)
    by_espn = {p.espn_id: p.player_id for p in snap.players if p.espn_id}
    t2m = _team_to_manager(state)
    payload = ctx.espn_fetch_boxscore(
        league_id, espn_season_id(state.league.season), first_scoring_period_id(state.league.season, period)
    )
    teams = parse_boxscore(payload, period)
    now = now_iso()
    records = []
    for team_id, rows in teams.items():
        mid = t2m.get(team_id)
        if mid is None:
            continue
        for r in rows:
            records.append(
                {
                    "period": period,
                    "manager_id": mid,
                    "player_id": by_espn.get(r.espn_player_id, f"espn:{r.espn_player_id}"),
                    "espn_id": r.espn_player_id,
                    "name": r.name,
                    "lineup_slot_id": r.lineup_slot_id,
                    "games": r.games,
                    "minutes": r.minutes,
                    "stats": r.stats,
                    "source": "espn_boxscore",
                    "fetched_at": now,
                }
            )
    if records:
        ctx.store.upsert_period_player_stats(session_id, records)
    return len(records)


def _refresh_period_stats(ctx: AppContext, session_id: str, period: int, warnings: list[str]) -> None:
    """Current period and the one before it (its final numbers settle after the week ends)."""
    for p in (period - 1, period):
        if p < 1:
            continue
        try:
            store_period_stats(ctx, session_id, p)
        except Exception as e:  # noqa: BLE001 - box scores are an add-on to the sync, never block it
            log.warning("ESPN box score for period %s not stored: %s", p, e)
            warnings.append(f"ESPN box score for week {p} not refreshed ({e})")


def _box_score_notes(available: list[int], records: list[dict[str, Any]], period: int | None) -> list[str]:
    notes: list[str] = []
    if period is not None and period not in available:
        notes.append(f"no ESPN box scores stored for week {period} (sync while or after that week to capture it)")
    if not records and period is None:
        notes.append("no ESPN box scores stored yet: run a sync during a matchup week")
    return notes


def _unknown_notes(snap, records: list[dict[str, Any]]) -> list[str]:
    unknown = sorted({r["name"] for r in records if r["player_id"] not in snap.index})
    return [f"not in the projection snapshot (no baseline, not ranked): {', '.join(unknown)}"] if unknown else []


def _season_view(ranked, snap, state: DraftState, pid: str) -> S.PlayerView:
    """A player view rated on the in-season snapshot with the session snapshot as ``preseason``, as
    ``insights.Ctx.view`` does, so a player's OVR is the same on every season page (DEC-39)."""
    i = ranked.index.get(pid)
    if i is None:
        return svc.player_view(snap, snap.index[pid], state, preseason=snap)
    return svc.player_view(ranked, i, state, preseason=snap)


def _performer_row[R: (S.PerformerRow, S.LeaguePerformerRow)](
    ranked, snap, state: DraftState, row: dict[str, Any], rank: int, cls: type[R]
) -> R:
    """A ``rank_performers`` row (plus any extra fields, e.g. ``manager_id``) as the given response model.
    Contribution and baseline come from the session snapshot (DEC-33); the player view is rated in-season."""
    fields = dict(row)
    pid = fields.pop("player_id")
    return cls(rank=rank, player=_season_view(ranked, snap, state, pid), **fields)


def _no_game_records(records: list[dict[str, Any]], roster: list[str], period: int | None) -> list[dict[str, Any]]:
    """Zero-game rows for players on the roster now who have no stored games for the team in this selection
    (e.g. a recent pickup), so the performers list shows the whole current roster. None when the selection has
    no box scores at all: the screen then says no stats are in yet instead of listing a team of zeros."""
    if not records:
        return []
    seen = {r["player_id"] for r in records}
    return [
        {"player_id": p, "period": period or 0, "games": 0, "minutes": 0.0, "stats": {}} for p in roster if p not in seen
    ]


def performers(ctx: AppContext, session_id: str, manager_id: str, period: int | None) -> S.PerformersResponse:
    meta, state = _session(ctx, session_id)
    if manager_id not in {m.id for m in state.league.managers}:
        raise SeasonError(422, "unknown_manager", f"unknown manager {manager_id}")
    snap = _snapshot(ctx, meta)
    available = ctx.store.periods_with_stats(session_id)
    records = ctx.store.period_player_stats(session_id, period=period, manager_id=manager_id)
    notes = _box_score_notes(available, records, period)
    roster = state.current_roster(manager_id)
    contributors, overperformers = rank_performers(snap, state, records + _no_game_records(records, roster, period))
    units, rates = unit_sizes(snap, state.league)
    ranked = in_season(ctx, state, snap).snap
    roster = set(roster)

    def row(r: dict[str, Any], rank: int) -> S.PerformerRow:
        return _performer_row(ranked, snap, state, {**r, "on_roster": r["player_id"] in roster}, rank, S.PerformerRow)

    c_rows = [row(r, i + 1) for i, r in enumerate(contributors)]
    o_rows = [row(r, i + 1) for i, r in enumerate(overperformers)]
    notes += _unknown_notes(snap, records)
    return S.PerformersResponse(
        ids=svc.response_ids(state, snap, ctx.settings.default_seed),
        manager_id=manager_id,
        scope="week" if period is not None else "season",
        period=period,
        periods_available=available,
        baseline=BASELINE_LABEL,
        source="ESPN applied box scores per matchup period (what counted for the fantasy team that week)",
        categories=state.league.categories,
        unit_sizes=units,
        benchmark_rates=rates,
        contributors=c_rows,
        overperformers=o_rows,
        notes=notes,
    )


def _owner_stints(records: list[dict[str, Any]]) -> dict[str, list[S.OwnerStint]]:
    """player -> the teams his stored games counted for, in order of first week, with weeks and games."""
    acc: dict[str, dict[str, dict[str, Any]]] = {}
    for r in sorted(records, key=lambda x: (int(x["period"]), x["manager_id"])):
        if int(r.get("games") or 0) <= 0:
            continue
        stint = acc.setdefault(r["player_id"], {}).setdefault(r["manager_id"], {"periods": [], "games": 0})
        if int(r["period"]) not in stint["periods"]:
            stint["periods"].append(int(r["period"]))
        stint["games"] += int(r["games"])
    return {
        pid: [S.OwnerStint(manager_id=m, periods=v["periods"], games=v["games"]) for m, v in by_mgr.items()]
        for pid, by_mgr in acc.items()
    }


def league_performers(ctx: AppContext, session_id: str, period: int | None) -> S.LeaguePerformersResponse:
    """Every rostered player on one ranking, each with all his ESPN-counted games and who they counted for."""
    meta, state = _session(ctx, session_id)
    snap = _snapshot(ctx, meta)
    available = ctx.store.periods_with_stats(session_id)
    records = ctx.store.period_player_stats(session_id, period=period)
    notes = _box_score_notes(available, records, period)
    # one row per player: ``aggregate`` sums his period rows whichever team they counted for
    contributors, _ = rank_performers(snap, state, records)
    ranked = in_season(ctx, state, snap).snap
    stints = _owner_stints(records)
    owner_now = {pid: m for m, roster in state.current_rosters().items() for pid in roster}
    rows = [{**r, "owner_id": owner_now.get(r["player_id"]), "owners": stints.get(r["player_id"], [])} for r in contributors]
    units, rates = unit_sizes(snap, state.league)
    notes += _unknown_notes(snap, records)
    return S.LeaguePerformersResponse(
        ids=svc.response_ids(state, snap, ctx.settings.default_seed),
        scope="week" if period is not None else "season",
        period=period,
        periods_available=available,
        baseline=BASELINE_LABEL,
        source="ESPN applied box scores per matchup period (what counted for each fantasy team that week)",
        categories=state.league.categories,
        unit_sizes=units,
        benchmark_rates=rates,
        managers={m.id: m.name for m in state.league.managers},
        user_manager_id=state.league.user_manager_id,
        rows=[_performer_row(ranked, snap, state, r, i + 1, S.LeaguePerformerRow) for i, r in enumerate(rows)],
        notes=notes,
    )


# --- predictions log ------------------------------------------------------------------------------


def _today() -> date:
    """US calendar date (UTC minus 6 h, like the schedule model); patched in tests."""
    return (datetime.now(UTC) - timedelta(hours=6)).date()


def record_predictions(
    ctx: AppContext, session_id: str, state: DraftState, pairs: list[S.MatchupPairView], period: int
) -> None:
    """Write this period's projected winners. Once the period has started the rows are frozen."""
    try:
        started = _today() >= period_window(state.league.season, period)[0]
    except ValueError:
        started = False
    existing = {(r["period"], r["home_manager_id"]): r for r in ctx.store.predictions(session_id)}
    now = now_iso()
    for pair in pairs:
        prev = existing.get((period, pair.home_manager_id))
        if prev is not None and prev.get("locked"):
            continue
        if prev is not None and started:
            # the week began since the last write: freeze the last pre-week projection as it was
            ctx.store.upsert_prediction(session_id, period, pair.home_manager_id, {**prev, "locked": True})
            continue
        o = pair.odds
        if o is None:
            winner, p_winner, p_tie = None, None, None
        else:
            home_wins = o.p_win_a > o.p_win_b or (o.p_win_a == o.p_win_b and o.expected_a >= o.expected_b)
            winner = pair.home_manager_id if home_wins else pair.away_manager_id
            p_winner, p_tie = (o.p_win_a if home_wins else o.p_win_b), o.p_tie
        ctx.store.upsert_prediction(
            session_id,
            period,
            pair.home_manager_id,
            {
                "period": period,
                "home_manager_id": pair.home_manager_id,
                "away_manager_id": pair.away_manager_id,
                "predicted_winner": winner,
                "p_winner": p_winner,
                "p_tie": p_tie,
                "expected_home": o.expected_a if o else None,
                "expected_away": o.expected_b if o else None,
                "locked": started,
                "predicted_at": now,
            },
        )


def _actual_winner(
    league: EspnLeague | None, state: DraftState, rec: dict[str, Any]
) -> tuple[str | None, dict[str, float] | None]:
    """ESPN's decided result for a prediction row: (winner id | 'tie' | None, cats by manager)."""
    if league is None or rec.get("away_manager_id") is None:
        return None, None
    t2m = _team_to_manager(state)
    for r in week_results(league, int(rec["period"]), t2m, state.league.categories):
        if r.away is None or r.home.manager_id != rec["home_manager_id"]:
            continue
        cats = {r.home.manager_id: r.home.cats_won, r.away.manager_id: r.away.cats_won}
        try:
            over = _today() > period_window(state.league.season, int(rec["period"]))[1]
        except ValueError:
            over = False
        if r.winner in ("HOME", "AWAY", "TIE"):
            winner = {"HOME": r.home.manager_id, "AWAY": r.away.manager_id, "TIE": "tie"}[r.winner]
        elif over:
            winner = (
                r.home.manager_id
                if r.home.cats_won > r.away.cats_won
                else r.away.manager_id
                if r.away.cats_won > r.home.cats_won
                else "tie"
            )
        else:
            return None, cats
        return winner, cats
    return None, None


def roster_moves(ctx: AppContext, session_id: str, period: int | None) -> S.RosterMovesResponse:
    """Every post-draft add and drop from the event log, dated by the matchup period it landed in.

    A player dropped by one manager and added by another in the same event is a trade."""
    from app.draft.events import EventType
    from app.season.weeks import _us_date, current_period

    meta, state = _session(ctx, session_id)
    snap = _snapshot(ctx, meta)
    ranked = in_season(ctx, state, snap).snap
    names = {m.id: m.name for m in state.league.managers}
    rows: list[S.RosterMoveView] = []
    for ev in ctx.store.events(session_id):
        if ev.type != EventType.roster_changed:
            continue
        stamp = str(ev.payload.get("effective_at") or ev.created_at)
        try:
            when = _us_date(stamp)
        except ValueError:
            when = _us_date(ev.created_at)
        per = current_period(state.league.season, when)
        moves = ev.payload.get("moves", [])
        dropped_by = {pid: str(m["manager_id"]) for m in moves for pid in m.get("dropped", [])}
        added_by = {pid: str(m["manager_id"]) for m in moves for pid in m.get("added", [])}
        for m in moves:
            mid = str(m["manager_id"])
            src = str(m.get("source_ref") or ev.source)
            for kind, ids, other in (("add", m.get("added", []), dropped_by), ("drop", m.get("dropped", []), added_by)):
                for pid in ids:
                    if pid not in snap.index:
                        continue
                    trade = other.get(pid) not in (None, mid)
                    rows.append(
                        S.RosterMoveView(
                            manager_id=mid,
                            manager_name=names.get(mid, mid),
                            kind=kind,
                            player=_season_view(ranked, snap, state, pid),
                            effective_at=stamp,
                            period=per,
                            source=src,
                            trade=trade,
                        )
                    )
    periods = sorted({r.period for r in rows})
    if period is not None:
        rows = [r for r in rows if r.period == period]
    rows.sort(key=lambda r: (r.effective_at, r.manager_name, r.kind == "add", r.player.name), reverse=True)
    return S.RosterMovesResponse(
        ids=svc.response_ids(state, snap, ctx.settings.default_seed), period=period, periods_available=periods, moves=rows
    )


def predictions(ctx: AppContext, session_id: str) -> S.PredictionsResponse:
    meta, state = _session(ctx, session_id)
    snap = _snapshot(ctx, meta)
    league_id = state.league.espn_league_id
    league = cached_league(ctx, league_id, state.league.season) if league_id else None
    rows: list[S.PredictionView] = []
    decided = correct = 0
    brier_sum = 0.0
    by_period: dict[str, dict[str, int]] = {}
    for rec in ctx.store.predictions(session_id):
        winner, cats = _actual_winner(league, state, rec)
        is_correct = None
        if winner is not None and rec.get("predicted_winner") is not None:
            is_correct = winner == rec["predicted_winner"]
            decided += 1
            correct += int(is_correct)
            outcome = 1.0 if is_correct else 0.5 if winner == "tie" else 0.0
            brier_sum += (float(rec["p_winner"]) - outcome) ** 2
            bp = by_period.setdefault(str(rec["period"]), {"n_decided": 0, "n_correct": 0})
            bp["n_decided"] += 1
            bp["n_correct"] += int(is_correct)
        rows.append(S.PredictionView(**rec, actual_winner=winner, actual_cats=cats, correct=is_correct))
    n_pred = sum(1 for r in rows if r.predicted_winner is not None)
    return S.PredictionsResponse(
        ids=svc.response_ids(state, snap, ctx.settings.default_seed),
        predictions=rows,
        summary=S.PredictionSummary(
            n_predicted=n_pred,
            n_decided=decided,
            n_correct=correct,
            hit_rate=(correct / decided) if decided else None,
            brier=(brier_sum / decided) if decided else None,
            by_period=by_period,
        ),
    )


# --- reads ---------------------------------------------------------------------------------------


def _odds_view(o) -> S.MatchupOddsView:
    return S.MatchupOddsView(
        period=o.period,
        manager_a=o.manager_a,
        manager_b=o.manager_b,
        expected_a=o.expected_a,
        expected_b=o.expected_b,
        p_win_a=o.p_win_a,
        p_tie=o.p_tie,
        p_win_b=o.p_win_b,
        cat_p_a=o.cat_p_a,
        modal_score=list(o.modal_score),
        games_a=o.games_a,
        games_b=o.games_b,
        notes=list(o.notes),
    )


def _pairs(
    ctx: AppContext, snap, state: DraftState, league: EspnLeague | None, period: int, seed: int
) -> list[S.MatchupPairView]:
    if league is None:
        return []
    t2m = _team_to_manager(state)
    status = status_overlay(snap, ctx.live_status(league.league_id))
    ir = _ir_ids(league, snap)
    out = []
    for m in league.matchups_for(period):
        home = t2m.get(m.home.team_id)
        away = t2m.get(m.away.team_id) if m.away is not None else None
        if home is None:
            continue
        odds = None
        if away is not None:
            odds = _odds_view(matchup_odds(snap, state, home, away, period, seed, ctx.get_schedule(), status, ir))
        out.append(S.MatchupPairView(period=period, home_manager_id=home, away_manager_id=away, odds=odds))
    return out


def _period(state: DraftState, rec: dict[str, Any] | None, requested: int | None) -> int:
    if requested is not None:
        return requested
    if rec and rec.get("current_period"):
        return int(rec["current_period"])
    return current_period(state.league.season, datetime.now(UTC).date())


def overview(ctx: AppContext, session_id: str, seed: int | None, period: int | None) -> S.SeasonOverview:
    meta, state = _session(ctx, session_id)
    snap = _snapshot(ctx, meta)
    seed = seed if seed is not None else ctx.settings.default_seed
    rec = ctx.store.get_sync(session_id)
    league_id = state.league.espn_league_id
    league = cached_league(ctx, league_id, state.league.season) if league_id else None
    season = in_season(ctx, state, snap)
    power = _power(ctx, season.snap, state, league, seed)
    movement: dict[str, int] = {}
    prev = (rec or {}).get("previous_power") or None
    if prev:
        prev_rank = {r["manager_id"]: r["rank"] for r in prev}
        movement = {p.manager_id: prev_rank[p.manager_id] - p.rank for p in power if p.manager_id in prev_rank}
    period_n = _period(state, rec, period)
    pairs = _pairs(ctx, season.snap, state, league, period_n, seed)
    if pairs:
        record_predictions(ctx, session_id, state, pairs, period_n)
    uid = state.league.user_manager_id
    user_pair = next((p for p in pairs if uid in (p.home_manager_id, p.away_manager_id)), None)
    synced_at = (rec or {}).get("fetched_at")
    if league is not None and (synced_at is None or league.fetched_at > synced_at):
        synced_at = league.fetched_at
    return S.SeasonOverview(
        ids=svc.response_ids(state, snap, seed),
        linked=league_id is not None,
        league_name=league.settings.name if league else None,
        synced_at=synced_at,
        summary=(rec or {}).get("summary"),
        warnings=list((rec or {}).get("warnings") or []),
        current_period=period_n,
        league_categories=state.league.categories,
        manager_names={m.id: m.name for m in state.league.managers},
        power=[S.TeamPowerView(**p.__dict__) for p in power],
        movement=movement,
        matchups=pairs,
        user_matchup=user_pair,
        minutes=season.meta,
    )


def matchup(
    ctx: AppContext, session_id: str, period: int, team_a: str, team_b: str, seed: int | None
) -> S.MatchupResponse:
    meta, state = _session(ctx, session_id)
    ids = {m.id for m in state.league.managers}
    if team_a not in ids or team_b not in ids or team_a == team_b:
        raise SeasonError(422, "unknown_manager", "team_a and team_b must be two different manager ids")
    snap = _snapshot(ctx, meta)
    seed = seed if seed is not None else ctx.settings.default_seed
    league_id = state.league.espn_league_id
    league = cached_league(ctx, league_id, state.league.season) if league_id else None
    status = status_overlay(snap, ctx.live_status(league_id) if league_id else None)
    ranked = in_season(ctx, state, snap).snap
    odds = matchup_odds(ranked, state, team_a, team_b, period, seed, ctx.get_schedule(), status, _ir_ids(league, snap))
    return S.MatchupResponse(ids=svc.response_ids(state, snap, seed), odds=_odds_view(odds))


def _actual_view(line: gl.ActualLine | None) -> S.ActualLineView | None:
    return None if line is None else S.ActualLineView(**asdict(line))


def free_agents(
    ctx: AppContext, session_id: str, limit: int, position: str | None, q: str | None, actuals: gl.Scope = "week"
) -> S.FreeAgentsResponse:
    meta, state = _session(ctx, session_id)
    snap = _snapshot(ctx, meta)
    rec = ctx.store.get_sync(session_id)
    league_id = state.league.espn_league_id
    league = cached_league(ctx, league_id, state.league.season) if league_id else None
    status = status_overlay(snap, ctx.live_status(league_id) if league_id else None)
    season = in_season(ctx, state, snap)
    ranked = season.snap
    rows = rank_free_agents(ranked, state, status, _ir_ids(league, snap), limit=limit, position=position, q=q)
    # Actual production comes only from logs stored by an explicit refresh; nothing is fetched here.
    # Actual lines compare against the preseason projection (DEC-33), not the minutes-adjusted one.
    logs, logs_meta = season.logs, season.logs_meta
    lines: dict[str, gl.ActualLine] = {}
    actuals_meta: S.ActualsMetaView | None = None
    if logs is not None and logs_meta is not None:
        period, window = gl.scope_window(state.league.season, actuals, gl.today_for_games())
        ids = [f.player_id for f in rows] + [f.best_drop for f in rows if f.best_drop]
        lines = gl.actual_lines(snap, state.league, logs, window, ids)
        actuals_meta = S.ActualsMetaView(
            scope=actuals,
            period=period,
            window_start=window[0].isoformat(),
            window_end=window[1].isoformat(),
            fetched_at=logs_meta.fetched_at,
            rows=logs_meta.rows,
            max_game_date=logs_meta.max_game_date,
        )
    items = []
    for f in rows:
        drop = ranked.index.get(f.best_drop) if f.best_drop else None
        items.append(
            S.FreeAgentView(
                player=svc.player_view(ranked, ranked.index[f.player_id], state, preseason=snap),
                score=f.score,
                z=f.z,
                drop_z=f.drop_z,
                best_drop=svc.player_view(ranked, drop, state, preseason=snap) if drop is not None else None,
                drop_value=f.drop_value,
                swap_delta=f.swap_delta,
                injury_status=f.injury_status,
                percent_owned=f.percent_owned,
                flags=list(f.flags),
                actual=_actual_view(lines.get(f.player_id)),
                drop_actual=_actual_view(lines.get(f.best_drop)) if f.best_drop else None,
                minutes=_minutes_view(season.info.get(f.player_id)),
                drop_minutes=_minutes_view(season.info.get(f.best_drop)) if f.best_drop else None,
            )
        )
    return S.FreeAgentsResponse(
        ids=svc.response_ids(state, snap, ctx.settings.default_seed),
        items=items,
        synced_at=(rec or {}).get("fetched_at"),
        actuals=actuals_meta,
        minutes=season.meta,
    )


def game_logs_meta(ctx: AppContext, session_id: str) -> S.GameLogsView:
    _, state = _session(ctx, session_id)
    season = state.league.season
    _, meta = gl.load_game_logs(ctx.settings.data_dir, season)
    if meta is None:
        return S.GameLogsView(season=season, fetched_at=None, rows=0, max_game_date=None)
    return S.GameLogsView(season=season, fetched_at=meta.fetched_at, rows=meta.rows, max_game_date=meta.max_game_date)


# --- trends --------------------------------------------------------------------------------------

NO_TREND_LOGS = "no game logs stored yet"


def trends_cache_clear() -> None:
    _TRENDS_CACHE.clear()


def _trend_inputs(ctx: AppContext, state: DraftState, snap):
    """(snapshot to compute on, logs, logs key, fetched_at). A demo snapshot gets synthetic logs
    generated in memory and never reads the stored (real) logs."""
    season = state.league.season
    if snap.is_demo:
        from app.demo.game_logs import generate_demo_game_logs, link_demo_ids

        try:
            start = season_start(season)
        except ValueError:
            return snap, None, None, None
        end = gl.today_for_games() - timedelta(days=1)
        logs = generate_demo_game_logs(snap, start, end)
        return link_demo_ids(snap), logs, f"demo:{end.isoformat()}", None
    logs, meta = gl.load_game_logs(ctx.settings.data_dir, season)
    key = meta.fetched_at if meta else None
    return snap, logs, key, key


def trends(ctx: AppContext, session_id: str) -> S.TrendsResponse:
    """Fantasy OVR per game date for this session's league (reads stored logs only; never fetches)."""
    meta, state = _session(ctx, session_id)
    snap = _snapshot(ctx, meta)
    strategy = state.strategy
    base, logs, key, fetched_at = _trend_inputs(ctx, state, snap)
    overrides = dict(strategy.minutes_overrides)
    dates, series = cached_fantasy_trend(base, state.league, logs, key, overrides, bool(strategy.in_season_minutes))
    return S.TrendsResponse(
        dates=dates,
        series=[
            S.TrendSeriesView(
                player_id=t.player_id,
                name=t.name,
                team=t.team,
                positions=list(t.positions),
                points=[S.TrendPointView(date=d, ovr=o) for d, o in t.points],
            )
            for t in series
        ],
        source="demo" if snap.is_demo else "derived:fantasy-ovr-trend",
        fetched_at=fetched_at,
        is_demo=bool(snap.is_demo),
        overrides=len(overrides),
        reason=None if series else NO_TREND_LOGS,
    )


def refresh_game_logs(ctx: AppContext, session_id: str) -> S.GameLogsView:
    _, state = _session(ctx, session_id)
    season = state.league.season
    try:
        meta = gl.refresh_game_logs(ctx.settings.data_dir, season)
    except Exception as e:  # noqa: BLE001 - provider errors become a 502 the UI can show
        raise SeasonError(502, "provider_unavailable", f"could not fetch NBA game logs: {e}") from e
    return S.GameLogsView(season=season, fetched_at=meta.fetched_at, rows=meta.rows, max_game_date=meta.max_game_date)


def results(ctx: AppContext, session_id: str, period: int, seed: int | None) -> S.WeekResultsResponse:
    meta, state = _session(ctx, session_id)
    league_id = state.league.espn_league_id
    if league_id is None:
        raise SeasonError(409, "not_linked", "link this session to an ESPN league first")
    league = cached_league(ctx, league_id, state.league.season)
    if league is None:
        raise SeasonError(409, "not_synced", "run an ESPN sync first")
    snap = _snapshot(ctx, meta)
    seed = seed if seed is not None else ctx.settings.default_seed
    rows = week_results(league, period, _team_to_manager(state), state.league.categories)

    def side(s):
        return (
            None
            if s is None
            else S.WeekSideView(manager_id=s.manager_id, values=s.values, results=s.results, cats_won=s.cats_won)
        )

    return S.WeekResultsResponse(
        ids=svc.response_ids(state, snap, seed),
        period=period,
        results=[
            S.WeekResultView(period=r.period, home=side(r.home), away=side(r.away), winner=r.winner) for r in rows
        ],
        projected=_pairs(ctx, snap, state, league, period, seed),
    )
