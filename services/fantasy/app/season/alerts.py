"""Player alerts for the brief and the Today tab: returns from absence, injuries, and minutes jumps (DEC-38).

Two sources, both read from stored data:
- the game logs: a player who just played after a long gap (back from injury, or a season debut) and
  a player whose minutes over his last few games jumped well above his earlier ones (a teammate went
  down, a rotation change);
- ESPN status, today's against the last stored status from an earlier day: OUT -> active is a
  return, active -> OUT or day-to-day is a new injury.
Pure functions: no I/O.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

import pandas as pd

AlertKind = Literal["returned", "status_return", "injury", "minutes_up"]
OUT_LIKE = frozenset({"OUT", "INJURY_RESERVE", "SUSPENSION"})
INJURED = OUT_LIKE | {"DAY_TO_DAY"}


@dataclass(frozen=True)
class AlertConfig:
    gap_days: int = 8  # days without a game that count as an absence
    recent_days: int = 4  # the return or surge must include a game this recent
    debut_after_days: int = 14  # a first game this long after opening night is a season debut
    surge_games: int = 3
    surge_prior_games: int = 3
    surge_minutes: float = 6.0


DEFAULT_ALERTS = AlertConfig()


@dataclass(frozen=True)
class LogAlert:
    nba_id: int
    kind: AlertKind
    last_game: str
    days_out: int | None = None  # returns: days between the previous game (or opening night) and the return
    minutes_recent: float | None = None
    minutes_before: float | None = None
    debut: bool = False  # a return whose first game of the season this is


@dataclass(frozen=True)
class StatusAlert:
    player_id: str
    kind: AlertKind
    before: str
    after: str


def _norm(status: str | None) -> str:
    s = (status or "ACTIVE").upper()
    return "ACTIVE" if s in ("", "NONE", "NORMAL") else s


def log_alerts(
    logs: pd.DataFrame | None, today: date, season_start: date, cfg: AlertConfig = DEFAULT_ALERTS
) -> list[LogAlert]:
    if logs is None or logs.empty:
        return []
    frame = logs.assign(_d=pd.to_datetime(logs["game_date"]).dt.date).sort_values(["nba_id", "_d"])
    fresh = today - timedelta(days=cfg.recent_days)
    out: list[LogAlert] = []
    for nba_id, g in frame.groupby("nba_id", sort=False):
        days = list(g["_d"])
        last = days[-1]
        if last < fresh:
            continue
        before = days[-2] if len(days) > 1 else None
        gap = (last - before).days if before else (last - season_start).days
        if (before and gap >= cfg.gap_days) or (before is None and gap >= cfg.debut_after_days):
            out.append(LogAlert(int(nba_id), "returned", last.isoformat(), days_out=gap, debut=before is None))
            continue
        mins = list(g["min"].astype(float))
        if len(mins) >= cfg.surge_games + cfg.surge_prior_games:
            recent = sum(mins[-cfg.surge_games :]) / cfg.surge_games
            prior = mins[: -cfg.surge_games]
            earlier = sum(prior) / len(prior)
            if recent - earlier >= cfg.surge_minutes:
                out.append(
                    LogAlert(int(nba_id), "minutes_up", last.isoformat(), None, round(recent, 1), round(earlier, 1))
                )
    return out


def status_alerts(previous: Mapping[str, str | None], current: Mapping[str, str | None]) -> list[StatusAlert]:
    """Changes between an earlier day's ESPN status and today's, for players present in both."""
    out: list[StatusAlert] = []
    for pid, now in current.items():
        if pid not in previous:
            continue
        a, b = _norm(previous[pid]), _norm(now)
        if a == b or b == "NO_TEAM" or a == "NO_TEAM":
            continue
        if a in OUT_LIKE and b not in OUT_LIKE:
            out.append(StatusAlert(pid, "status_return", a, b))
        elif b in INJURED and (a == "ACTIVE" or (a == "DAY_TO_DAY" and b in OUT_LIKE)):
            out.append(StatusAlert(pid, "injury", a, b))
    return out
