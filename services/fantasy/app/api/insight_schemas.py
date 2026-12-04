"""Response models for the season insight screens (DEC-38): compare, brief, alerts, schedule, punt."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from app.api.schemas import ActualLineView, MinutesView, PlayerView, ResponseIds


class TeamNeedsView(BaseModel):
    """Where the user's team ranks per category (1 = best) and the weight each category gets."""

    ranks: dict[str, int]
    n_teams: int
    weak: list[str]
    strong: list[str]
    weights: dict[str, float]


class ComparePlayerView(BaseModel):
    player: PlayerView  # per_game is the in-season line (minutes and rates blended)
    owner_id: str | None  # null = free agent
    on_ir: bool
    injury_status: str | None
    percent_owned: float | None
    z: dict[str, float]  # per-game z on the in-season snapshot
    value: float
    need_value: float  # z weighted by the user's team needs
    preseason_value: float  # the same per-game value on the preseason projection
    season: ActualLineView | None  # this season so far, from stored game logs
    last5: ActualLineView | None
    minutes: MinutesView | None
    rate_games: int | None  # games behind the per-minute rate blend (DEC-37)
    rate_weight: float | None


class SeasonCompareResponse(BaseModel):
    ids: ResponseIds
    keys: list[str]
    needs: TeamNeedsView
    players: list[ComparePlayerView]  # [a, b]
    delta: dict[str, float]  # a - b per category, per game
    value_delta: float
    need_delta: float
    verdict: str


AlertKindView = Literal["returned", "status_return", "injury", "minutes_up"]


class AlertView(BaseModel):
    kind: AlertKindView
    player: PlayerView
    owner_id: str | None
    mine: bool
    message: str
    last_game: str | None = None
    days_out: int | None = None
    minutes_recent: float | None = None
    minutes_before: float | None = None
    status_before: str | None = None
    status_after: str | None = None


class AlertsResponse(BaseModel):
    ids: ResponseIds
    today: str
    status_since: str | None  # when the earlier-day ESPN status was fetched (null = no status history yet)
    logs_through: str | None
    items: list[AlertView]


class BriefCategoryView(BaseModel):
    key: str
    label: str
    mine: float
    theirs: float
    leader: Literal["me", "them", "tie"]
    close: bool


class BriefPickupView(BaseModel):
    add: PlayerView
    drop: PlayerView
    need_gain: float


class BriefResponse(BaseModel):
    ids: ResponseIds
    date: str
    period: int
    opponent_id: str | None
    opponent: str | None
    record: list[int] | None  # [won, lost, tied] so far this week
    categories: list[BriefCategoryView]
    playing_today: list[PlayerView]
    slots: int
    injured: list[PlayerView]
    alerts: list[AlertView]
    pickups: list[BriefPickupView]
    headline: str
    lines: list[str]


class PeriodSpanView(BaseModel):
    period: int
    start: str
    end: str


class ScheduleTeamView(BaseModel):
    team: str
    games: list[int]
    total: int


class SchedulePlayerView(BaseModel):
    player: PlayerView
    owner_id: str | None
    games: list[int]
    total: int
    value: float  # per-game value on the in-season snapshot
    weighted: float  # value x total games: what the span is worth


class ScheduleResponse(BaseModel):
    ids: ResponseIds
    label: str
    periods: list[PeriodSpanView]
    teams: list[ScheduleTeamView]
    mine: list[SchedulePlayerView]
    free_agents: list[SchedulePlayerView]
    notes: list[str]


class PuntSwapView(BaseModel):
    add: PlayerView
    drop: PlayerView
    gain: float


class PuntScenarioView(BaseModel):
    punt: str | None  # null = balanced (no punt)
    swaps: list[PuntSwapView]
    win_prob: float  # every category in play
    plan_win_prob: float  # the punted category counted as lost every week
    expected_cats: float
    cat_win_prob: dict[str, float]
    delta_vs_baseline: float


class SeasonPuntResponse(BaseModel):
    ids: ResponseIds
    keys: list[str]
    baseline: PuntScenarioView
    scenarios: list[PuntScenarioView]
    needs: TeamNeedsView
    notes: list[str]
