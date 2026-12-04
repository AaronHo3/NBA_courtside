"""Season insight workflows shared by the HTTP routes and the CLI (DEC-38): compare two players, alerts,
the morning brief, the schedule planner and the punt finder.

Everything reads stored state (session, cached league, live status, game logs, NBA schedule) and ranks
on the in-season snapshot (minutes and per-minute rates blended, DEC-34/DEC-37). Nothing here fetches.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import date
from typing import Any

import numpy as np
import pandas as pd

from app.api import insight_schemas as I
from app.api import schemas as S
from app.api.deps import AppContext
from app.draft.events import DraftState
from app.engine.categories import PRIM_IDX
from app.engine.layer_a import standardized
from app.engine.schedule_model import average_daily_counted_by_value, games_per_week_for_players
from app.recommend import service as svc
from app.season import brief as B
from app.season import game_logs as gl
from app.season.alerts import INJURED, OUT_LIKE, log_alerts, status_alerts
from app.season.compare import TeamNeeds, compare_players, team_needs
from app.season.live_status import read_previous_status
from app.season.playoffs import playoff_periods, spans, team_games
from app.season.power import OUT_STATUSES, build_team_sims
from app.season.punt import PuntInputs, PuntResult, find_punts, team_week
from app.season.results import week_results
from app.season.service import (
    InSeason,
    SeasonError,
    _ir_ids,
    _minutes_view,
    _no_team_ids,
    _session,
    _snapshot,
    _team_schedule,
    _team_to_manager,
    cached_league,
    in_season,
)
from app.season.weeks import MAX_PERIOD, current_period, games_in_window, season_start

LAST_N = 5
MAX_ALERTS = 25
FA_ALERT_MARGIN = 1.0  # a free agent alert needs per-game value within this of the user's weakest player


@dataclass(frozen=True)
class Ctx:
    """Everything the insight screens read for one session, loaded once per request."""

    state: DraftState
    base: Any  # the session's snapshot (preseason projection)
    season: InSeason
    league: Any  # cached EspnLeague or None
    status: dict[str, dict[str, Any]]
    ir: frozenset[str]
    owners: dict[str, str]  # player_id -> manager_id

    @property
    def snap(self):
        return self.season.snap

    @property
    def uid(self) -> str:
        return self.state.league.user_manager_id

    def team(self, pid: str) -> str | None:
        return self.status.get(pid, {}).get("team") or self.snap.players[self.snap.index[pid]].team

    def injury(self, pid: str) -> str:
        return (self.status.get(pid, {}).get("injury_status") or "").upper()

    def view(self, pid: str) -> S.PlayerView:
        return svc.player_view(self.snap, self.snap.index[pid], self.state, preseason=self.base)

    def name(self, pid: str) -> str:
        return self.snap.players[self.snap.index[pid]].name

    def my_active(self) -> list[str]:
        return [p for p in self.state.current_roster(self.uid) if p in self.snap.index and p not in self.ir]

    def free_agent_ids(self) -> list[str]:
        return [p.player_id for p in self.snap.players if p.player_id not in self.owners]


def load(ctx: AppContext, session_id: str) -> Ctx:
    from app.season.live_status import status_overlay

    meta, state = _session(ctx, session_id)
    base = _snapshot(ctx, meta)
    league_id = state.league.espn_league_id
    league = cached_league(ctx, league_id, state.league.season) if league_id else None
    status = status_overlay(base, ctx.live_status(league_id) if league_id else None)
    owners = {pid: mid for mid, roster in state.current_rosters().items() for pid in roster}
    return Ctx(state, base, in_season(ctx, state, base), league, status, _ir_ids(league, base), owners)


def _ids(ctx: AppContext, c: Ctx) -> S.ResponseIds:
    return svc.response_ids(c.state, c.base, ctx.settings.default_seed)


def _needs_view(n: TeamNeeds) -> I.TeamNeedsView:
    return I.TeamNeedsView(
        ranks=n.ranks, n_teams=n.n_teams, weak=list(n.weak), strong=list(n.strong), weights=n.weights
    )


def _values(c: Ctx) -> np.ndarray:
    return standardized(c.snap, c.state.league).z_per_game.sum(axis=1)


def _need_values(c: Ctx, needs: TeamNeeds) -> np.ndarray:
    w = np.array([needs.weights[k] for k in needs.keys])
    return standardized(c.snap, c.state.league).z_per_game @ w


# --- compare -------------------------------------------------------------------------------------


def _line(c: Ctx, window: tuple[date, date], pid: str) -> S.ActualLineView | None:
    if c.season.logs is None:
        return None
    line = gl.actual_lines(c.base, c.state.league, c.season.logs, window, [pid]).get(pid)
    return S.ActualLineView(**asdict(line)) if line else None


def _last_n(c: Ctx, pid: str, n: int = LAST_N) -> S.ActualLineView | None:
    logs = c.season.logs
    nba_id = c.base.players[c.base.index[pid]].nba_id
    if logs is None or nba_id is None:
        return None
    days = pd.to_datetime(logs.loc[logs["nba_id"] == nba_id, "game_date"]).dt.date.sort_values()
    if days.empty:
        return None
    return _line(c, (days.iloc[-n:].iloc[0], days.iloc[-1]), pid)


def _verdict(c: Ctx, a: str, b: str, comp, needs: TeamNeeds) -> str:
    na, nb = c.name(a), c.name(b)
    better, worse, gap = (na, nb, comp.need_delta) if comp.need_delta >= 0 else (nb, na, -comp.need_delta)
    sign = 1 if comp.need_delta >= 0 else -1
    gains = sorted(needs.keys, key=lambda k: -sign * comp.delta[k] * needs.weights[k])
    top = [k for k in gains[:3] if sign * comp.delta[k] > 0.1]
    text = f"{better} helps your team more than {worse}: {gap:.2f} need-weighted value a game"
    labels = {cat.key: cat.label for cat in c.state.league.categories}
    text += f", mostly in {', '.join(labels.get(k, k) for k in top)}." if top else "."
    if comp.value_delta * comp.need_delta < 0:
        text += f" On plain value (every category equal) {worse} rates higher, so the difference is your team's needs."
    return text


def compare(ctx: AppContext, session_id: str, a: str, b: str) -> I.SeasonCompareResponse:
    c = load(ctx, session_id)
    for pid in (a, b):
        if pid not in c.snap.index:
            raise SeasonError(404, "unknown_player", f"player {pid} is not in the snapshot")
    if a == b:
        raise SeasonError(422, "same_player", "pick two different players")
    needs = team_needs(c.snap, c.state, c.ir)
    comp = compare_players(c.base, c.snap, c.state, a, b, needs)
    window = (season_start(c.state.league.season), gl.today_for_games())

    def side(s) -> I.ComparePlayerView:
        pid = s.player_id
        st = c.status.get(pid, {})
        rate = (c.season.rates or {}).get(pid)
        return I.ComparePlayerView(
            player=c.view(pid),
            owner_id=c.owners.get(pid),
            on_ir=pid in c.ir,
            injury_status=st.get("injury_status"),
            percent_owned=st.get("percent_owned"),
            z=s.z,
            value=s.value,
            need_value=s.need_value,
            preseason_value=s.preseason_value,
            season=_line(c, window, pid),
            last5=_last_n(c, pid),
            minutes=_minutes_view(c.season.info.get(pid)),
            rate_games=rate.games if rate else None,
            rate_weight=round(rate.weight, 3) if rate else None,
        )

    return I.SeasonCompareResponse(
        ids=_ids(ctx, c),
        keys=list(needs.keys),
        needs=_needs_view(needs),
        players=[side(comp.a), side(comp.b)],
        delta=comp.delta,
        value_delta=comp.value_delta,
        need_delta=comp.need_delta,
        verdict=_verdict(c, a, b, comp, needs),
    )


# --- alerts --------------------------------------------------------------------------------------


def _espn_status(frame: pd.DataFrame | None, snap) -> dict[str, str | None]:
    """player_id -> ESPN status from one stored status file only (no snapshot fallback)."""
    if frame is None or frame.empty:
        return {}
    by_espn = {p.espn_id: p.player_id for p in snap.players if p.espn_id}
    out: dict[str, str | None] = {}
    for row in frame.itertuples(index=False):
        pid = by_espn.get(int(row.espn_id)) if pd.notna(row.espn_id) else None
        if pid is None:
            continue
        team = getattr(row, "team", None)
        out[pid] = (
            "NO_TEAM"
            if team is None or (isinstance(team, float) and pd.isna(team))
            else (None if pd.isna(row.injury_status) else str(row.injury_status))
        )
    return out


def _status_word(s: str | None) -> str:
    return (s or "ACTIVE").replace("_", " ").lower()


def _alert_message(c: Ctx, kind: str, pid: str, **f: Any) -> str:
    who = c.name(pid) + ("" if c.owners.get(pid) == c.uid else " (free agent)" if pid not in c.owners else "")
    if kind == "returned":
        if f.get("debut"):
            return f"{who} made his season debut on {f['last_game']}."
        return f"{who} is back after {f['days_out']} days without a game (played {f['last_game']})."
    if kind == "minutes_up":
        return f"{who} is playing more: {f['minutes_recent']:.0f} minutes a game over his last 3, up from {f['minutes_before']:.0f}."
    if kind == "status_return":
        return (
            f"{who} is off the injury report ({_status_word(f['before'])} yesterday, {_status_word(f['after'])} now)."
        )
    return f"{who} is now {_status_word(f['after'])}."


def _alert_items(ctx: AppContext, c: Ctx) -> tuple[list[I.AlertView], str | None]:
    today = gl.today_for_games()
    mine = set(c.state.current_roster(c.uid))
    values = _values(c)
    floor = min((float(values[c.snap.index[p]]) for p in c.my_active()), default=0.0) - FA_ALERT_MARGIN
    by_nba = {p.nba_id: p.player_id for p in c.snap.players if p.nba_id is not None}

    def relevant(pid: str) -> bool:
        return pid in mine or (pid not in c.owners and float(values[c.snap.index[pid]]) >= floor)

    items: list[I.AlertView] = []
    seen: set[tuple[str, str]] = set()
    for a in log_alerts(c.season.logs, today, season_start(c.state.league.season)):
        pid = by_nba.get(a.nba_id)
        if pid is None or not relevant(pid):
            continue
        fields = {k: v for k, v in asdict(a).items() if k not in ("kind", "nba_id")}
        msg = _alert_message(c, a.kind, pid, **fields)
        items.append(
            I.AlertView(
                kind=a.kind,
                player=c.view(pid),
                owner_id=c.owners.get(pid),
                mine=pid in mine,
                message=msg,
                last_game=a.last_game,
                days_out=a.days_out,
                minutes_recent=a.minutes_recent,
                minutes_before=a.minutes_before,
            )
        )
        seen.add((pid, "returned" if a.kind == "returned" else a.kind))
    league_id = c.state.league.espn_league_id
    prev_frame = read_previous_status(ctx.settings.live_dir, league_id) if league_id else None
    since = str(prev_frame["fetched_at"].iloc[0]) if prev_frame is not None and len(prev_frame) else None
    current = _espn_status(ctx.live_status(league_id) if league_id else None, c.snap)
    for s in status_alerts(_espn_status(prev_frame, c.snap), current):
        if s.player_id not in c.snap.index or not relevant(s.player_id):
            continue
        if s.kind == "status_return" and (s.player_id, "returned") in seen:
            continue  # the log already says he is back
        items.append(
            I.AlertView(
                kind=s.kind,
                player=c.view(s.player_id),
                owner_id=c.owners.get(s.player_id),
                mine=s.player_id in mine,
                message=_alert_message(c, s.kind, s.player_id, before=s.before, after=s.after),
                status_before=s.before,
                status_after=s.after,
            )
        )
    order = {"injury": 0, "returned": 1, "status_return": 2, "minutes_up": 3}
    items.sort(key=lambda x: (not x.mine, order[x.kind], -float(values[c.snap.index[x.player.player_id]])))
    return items[:MAX_ALERTS], since


def alerts(ctx: AppContext, session_id: str) -> I.AlertsResponse:
    c = load(ctx, session_id)
    items, since = _alert_items(ctx, c)
    return I.AlertsResponse(
        ids=_ids(ctx, c),
        today=gl.today_for_games().isoformat(),
        status_since=since,
        logs_through=c.season.logs_meta.max_game_date if c.season.logs_meta else None,
        items=items,
    )


# --- brief ---------------------------------------------------------------------------------------


def _pickups(c: Ctx, needs: TeamNeeds, k: int = 3) -> list[tuple[str, str, float]]:
    """Best free-agent adds on the team's needs, each against the roster player worth least on them."""
    nv = _need_values(c, needs)
    roster = [p for p in c.my_active() if c.injury(p) != "NO_TEAM"]
    if not roster:
        return []
    drop = min(roster, key=lambda p: float(nv[c.snap.index[p]]))
    drop_v = float(nv[c.snap.index[drop]])
    fas = [p for p in c.free_agent_ids() if c.injury(p) not in OUT_STATUSES]
    fas.sort(key=lambda p: -float(nv[c.snap.index[p]]))
    return [(p, drop, round(float(nv[c.snap.index[p]]) - drop_v, 3)) for p in fas[:k] if nv[c.snap.index[p]] > drop_v]


def _week_scores(c: Ctx, period: int) -> tuple[str | None, list[B.CategoryScore]]:
    if c.league is None:
        return None, []
    cats = c.state.league.categories
    rows = week_results(c.league, period, _team_to_manager(c.state), cats)
    row = next((r for r in rows if c.uid in (r.home.manager_id, r.away.manager_id if r.away else None)), None)
    if row is None or row.away is None:
        return None, []
    me, them = (row.home, row.away) if row.home.manager_id == c.uid else (row.away, row.home)
    scores = []
    for cat in cats:
        mine, theirs = me.values.get(cat.key), them.values.get(cat.key)
        if mine is None or theirs is None:
            return them.manager_id, []
        scores.append(
            B.score_category(cat.key, cat.label, mine, theirs, cat.higher_is_better, cat.kind.value == "ratio")
        )
    return them.manager_id, scores


def brief(ctx: AppContext, session_id: str) -> I.BriefResponse:
    c = load(ctx, session_id)
    today = gl.today_for_games()
    season = c.state.league.season
    period = c.league.settings.current_matchup_period if c.league else current_period(season, today)
    opp_id, scores = _week_scores(c, period)
    names = {m.id: m.name for m in c.state.league.managers}
    sched = ctx.get_schedule()
    teams_today = games_in_window(sched, today, today) if sched is not None else {}
    active = c.my_active()
    playing = [p for p in active if c.injury(p) not in OUT_LIKE | {"NO_TEAM"} and teams_today.get(c.team(p) or "")]
    injured = [p for p in active if c.injury(p) in INJURED]
    alert_items, _ = _alert_items(ctx, c)
    needs = team_needs(c.snap, c.state, c.ir)
    picks = _pickups(c, needs)
    data = B.BriefData(
        date=today.isoformat(),
        period=period,
        opponent=names.get(opp_id) if opp_id else None,
        categories=tuple(scores),
        playing_today=tuple(c.name(p) for p in playing),
        slots=len(c.state.league.starting_slots),
        injured=tuple((c.name(p), c.injury(p)) for p in injured),
        alerts=tuple(a.message for a in alert_items[:4]),
        adds=tuple((c.name(a), c.name(d), g) for a, d, g in picks),
    )
    return I.BriefResponse(
        ids=_ids(ctx, c),
        date=data.date,
        period=period,
        opponent_id=opp_id,
        opponent=data.opponent,
        record=list(B.record(data)) if scores else None,
        categories=[I.BriefCategoryView(**asdict(s)) for s in scores],
        playing_today=[c.view(p) for p in playing],
        slots=data.slots,
        injured=[c.view(p) for p in injured],
        alerts=alert_items,
        pickups=[I.BriefPickupView(add=c.view(a), drop=c.view(d), need_gain=g) for a, d, g in picks],
        headline=B.headline(data),
        lines=B.lines(data),
    )


# --- schedule planner ----------------------------------------------------------------------------


def schedule(
    ctx: AppContext, session_id: str, start: int | None, end: int | None, limit: int = 25
) -> I.ScheduleResponse:
    c = load(ctx, session_id)
    season = c.state.league.season
    notes: list[str] = []
    if start is None and end is None:
        count = c.league.settings.matchup_period_count if c.league else 19
        periods = playoff_periods(count)
        label = f"Fantasy playoffs (weeks {periods[0]}–{periods[-1]})" if periods else "Fantasy playoffs"
        if not c.league:
            notes.append("league not synced: assuming playoffs start after week 19")
    else:
        lo = start or current_period(season, gl.today_for_games())
        hi = min(end or lo, MAX_PERIOD)
        if hi < lo:
            raise SeasonError(422, "bad_range", "end must be on or after start")
        periods = tuple(range(lo, hi + 1))
        label = f"Week {lo}" if lo == hi else f"Weeks {lo}–{hi}"
    sched = ctx.get_schedule()
    if sched is None:
        notes.append("NBA schedule not loaded: run make refresh")
    by_team = team_games(sched, season, periods)
    values = _values(c)

    def row(pid: str) -> I.SchedulePlayerView:
        games = by_team.get(c.team(pid) or "", [0] * len(periods))
        v = float(values[c.snap.index[pid]])
        return I.SchedulePlayerView(
            player=c.view(pid),
            owner_id=c.owners.get(pid),
            games=games,
            total=sum(games),
            value=round(v, 3),
            weighted=round(v * sum(games), 3),
        )

    mine = sorted((row(p) for p in c.state.current_roster(c.uid) if p in c.snap.index), key=lambda r: -r.total)
    fas = [p for p in c.free_agent_ids() if c.injury(p) not in OUT_STATUSES]
    fas.sort(key=lambda p: -float(values[c.snap.index[p]]))
    fa_rows = sorted((row(p) for p in fas[: limit * 3]), key=lambda r: -r.weighted)[:limit]
    teams = sorted(
        (I.ScheduleTeamView(team=t, games=g, total=sum(g)) for t, g in by_team.items()),
        key=lambda t: (-t.total, t.team),
    )
    return I.ScheduleResponse(
        ids=_ids(ctx, c),
        label=label,
        periods=[I.PeriodSpanView(period=s.period, start=s.start, end=s.end) for s in spans(season, periods)],
        teams=teams,
        mine=mine,
        free_agents=fa_rows,
        notes=notes,
    )


# --- punt finder ---------------------------------------------------------------------------------


def _counted_weights(c: Ctx, ts) -> Any:
    n_start = len(c.state.league.starting_slots)
    value = standardized(c.snap, c.state.league).z_per_game.sum(axis=1)
    minutes = c.snap.per_game[:, PRIM_IDX["MIN"]]

    def weights(idx: list[int]) -> np.ndarray:
        if ts is not None:
            teams = [c.snap.players[i].team for i in idx]
            return average_daily_counted_by_value(teams, [float(value[i]) for i in idx], n_start, ts)
        top = set(sorted(idx, key=lambda i: -minutes[i])[:n_start])
        return np.array([1.0 if i in top else 0.0 for i in idx])

    return weights


def punt(ctx: AppContext, session_id: str, max_swaps: int = 2) -> I.SeasonPuntResponse:
    c = load(ctx, session_id)
    league = c.state.league
    snap = c.snap
    no_team = _no_team_ids(ctx, c.base, league.espn_league_id)
    ts = _team_schedule(ctx, c.state)
    gpw = games_per_week_for_players([p.team for p in snap.players], snap.team_games_per_week)
    sims = build_team_sims(snap, c.state, c.ir, no_team, ts)
    opponents = tuple(
        team_week(
            snap,
            league.categories,
            t.counted_idx,
            np.array(t.weights) if t.weights else np.ones(len(t.counted_idx)),
            gpw,
        )
        for t in sims
        if t.manager_id != c.uid
    )
    roster = tuple(snap.index[p] for p in c.my_active() if p not in no_team)
    fas = tuple(snap.index[p] for p in c.free_agent_ids() if c.injury(p) not in OUT_STATUSES)
    report = find_punts(PuntInputs(snap, league, roster, opponents, fas, gpw, _counted_weights(c, ts)), max_swaps)
    base_win = report.baseline.win_prob

    def view(r: PuntResult) -> I.PuntScenarioView:
        return I.PuntScenarioView(
            punt=r.punt,
            swaps=[I.PuntSwapView(add=c.view(s.add), drop=c.view(s.drop), gain=s.gain) for s in r.swaps],
            win_prob=r.win_prob,
            plan_win_prob=r.plan_win_prob,
            expected_cats=r.expected_cats,
            cat_win_prob=r.cat_win_prob,
            delta_vs_baseline=round(r.win_prob - base_win, 4),
        )

    notes = [
        "Win chances are averaged over a week against every other team, on season-average schedules and today's rosters.",
        f"Each plan adds at most {max_swaps} free agents; trades are not considered.",
    ]
    if c.ir:
        notes.append("Players on IR are left out until they come back.")
    return I.SeasonPuntResponse(
        ids=_ids(ctx, c),
        keys=[k.key for k in league.categories],
        baseline=view(report.baseline),
        scenarios=[view(r) for r in report.scenarios],
        needs=_needs_view(team_needs(snap, c.state, c.ir)),
        notes=notes,
    )
