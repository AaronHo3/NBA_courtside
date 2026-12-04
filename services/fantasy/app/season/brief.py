"""The morning brief: this week's score, who plays today, injuries, alerts and the best pickup, as a
headline and a few short lines (DEC-38). Assembled by ``insights.brief``; this module only words it.
Pure: no I/O.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

Leader = Literal["me", "them", "tie"]
CLOSE_SHARE = 0.05  # counting categories within 5% are "close"
CLOSE_RATE = 0.01  # FG%/FT% within one point are "close"


@dataclass(frozen=True)
class CategoryScore:
    key: str
    label: str
    mine: float
    theirs: float
    leader: Leader
    close: bool


@dataclass(frozen=True)
class BriefData:
    date: str
    period: int
    opponent: str | None
    categories: tuple[CategoryScore, ...]  # empty before the week has stats or without a matchup
    playing_today: tuple[str, ...]
    slots: int
    injured: tuple[tuple[str, str], ...]  # (name, ESPN status)
    alerts: tuple[str, ...]
    adds: tuple[tuple[str, str, float], ...]  # (add, drop, need-weighted gain per game)


def score_category(
    key: str, label: str, mine: float, theirs: float, higher_is_better: bool, is_rate: bool
) -> CategoryScore:
    diff = (mine - theirs) * (1 if higher_is_better else -1)
    leader: Leader = "tie" if diff == 0 else ("me" if diff > 0 else "them")
    close = abs(mine - theirs) <= (CLOSE_RATE if is_rate else CLOSE_SHARE * max(abs(mine), abs(theirs), 1.0))
    return CategoryScore(key, label, mine, theirs, leader, close)


def record(d: BriefData) -> tuple[int, int, int]:
    won = sum(c.leader == "me" for c in d.categories)
    lost = sum(c.leader == "them" for c in d.categories)
    return won, lost, len(d.categories) - won - lost


def headline(d: BriefData) -> str:
    if d.opponent and d.categories:
        w, lost, t = record(d)
        state = "up" if w > lost else ("down" if lost > w else "tied")
        tie = f"-{t}" if t else ""
        return f"Week {d.period} vs {d.opponent}: {state} {w}-{lost}{tie}"
    if d.opponent:
        return f"Week {d.period} vs {d.opponent}"
    return f"Week {d.period}"


def lines(d: BriefData) -> list[str]:
    out: list[str] = []
    if d.categories:
        lead = [c.label for c in d.categories if c.leader == "me"]
        trail = [c.label for c in d.categories if c.leader == "them"]
        close = [c.label for c in d.categories if c.close]
        out.append("Leading " + (", ".join(lead) or "nothing") + "; trailing " + (", ".join(trail) or "nothing") + ".")
        if close:
            out.append("Close: " + ", ".join(close) + ".")
    n = len(d.playing_today)
    if n == 0:
        out.append("None of your players has a game today.")
    elif n > d.slots:
        out.append(f"{n} of your players play today for {d.slots} slots: bench the {n - d.slots} weakest.")
    else:
        out.append(f"{n} of your players play today ({d.slots} slots).")
    if d.injured:
        out.append(
            "Injuries: " + ", ".join(f"{name} ({status.replace('_', ' ').lower()})" for name, status in d.injured) + "."
        )
    out.extend(d.alerts)
    if d.adds:
        add, drop, gain = d.adds[0]
        out.append(f"Best pickup: {add} for {drop} ({gain:+.2f} a game on your needs).")
    return out
