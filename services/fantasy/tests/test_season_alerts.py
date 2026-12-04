"""Alerts from the game logs and ESPN status, the brief's wording, and playoff-week game counts."""

from __future__ import annotations

from datetime import date

import pandas as pd

from app.season.alerts import log_alerts, status_alerts
from app.season.brief import BriefData, headline, lines, score_category
from app.season.playoffs import playoff_periods, spans, team_games

START = date(2026, 10, 20)


def g(nba_id: int, day: str, minutes: float = 20.0) -> dict:
    return {"nba_id": nba_id, "game_date": day, "min": minutes}


def test_a_long_gap_then_a_recent_game_is_a_return():
    logs = pd.DataFrame([g(1, "2026-11-18"), g(1, "2026-11-20"), g(1, "2026-12-02")])
    [a] = log_alerts(logs, date(2026, 12, 3), START)
    assert a.kind == "returned" and a.days_out == 12 and a.last_game == "2026-12-02"


def test_returns_older_than_the_recent_window_are_not_news():
    logs = pd.DataFrame([g(1, "2026-11-01"), g(1, "2026-11-20")])
    assert log_alerts(logs, date(2026, 12, 3), START) == []


def test_a_late_first_game_is_a_season_debut():
    [a] = log_alerts(pd.DataFrame([g(2, "2026-12-01")]), date(2026, 12, 2), START)
    assert a.kind == "returned" and a.debut and a.days_out == (date(2026, 12, 1) - START).days


def test_minutes_jump_over_the_last_three_games():
    days = ["2026-11-20", "2026-11-22", "2026-11-24", "2026-11-28", "2026-11-30", "2026-12-02"]
    logs = pd.DataFrame([g(3, d, m) for d, m in zip(days, [12, 14, 13, 24, 26, 25], strict=True)])
    [a] = log_alerts(logs, date(2026, 12, 3), START)
    assert a.kind == "minutes_up" and a.minutes_recent == 25.0 and a.minutes_before == 13.0


def test_status_changes():
    prev = {"a": "OUT", "b": None, "c": "DAY_TO_DAY", "d": "OUT", "e": "ACTIVE"}
    cur = {"a": "ACTIVE", "b": "DAY_TO_DAY", "c": "OUT", "d": "OUT", "e": "NO_TEAM", "new": "OUT"}
    got = {(s.player_id, s.kind) for s in status_alerts(prev, cur)}
    assert got == {("a", "status_return"), ("b", "injury"), ("c", "injury")}


def brief(**over) -> BriefData:
    base = dict(
        date="2026-12-03",
        period=7,
        opponent="Rivals",
        categories=(
            score_category("PTS", "PTS", 400, 360, True, False),
            score_category("AST", "AST", 88, 89, True, False),
            score_category("FG_PCT", "FG%", 0.47, 0.475, True, True),
        ),
        playing_today=("A", "B", "C"),
        slots=10,
        injured=(("Maxey", "DAY_TO_DAY"),),
        alerts=("Mara (free agent) is back after 12 days out.",),
        adds=(("Mara", "Suggs", 0.81),),
    )
    base.update(over)
    return BriefData(**base)


def test_brief_headline_and_lines():
    d = brief()
    assert headline(d) == "Week 7 vs Rivals: down 1-2"
    text = "\n".join(lines(d))
    assert "Leading PTS; trailing AST, FG%." in text
    assert "Close: AST, FG%." in text
    assert "3 of your players play today (10 slots)." in text
    assert "Maxey (day to day)" in text and "Mara (free agent) is back" in text
    assert "Best pickup: Mara for Suggs (+0.81" in text


def test_brief_crowded_day_and_no_matchup():
    d = brief(opponent=None, categories=(), playing_today=tuple("ABCDEFGHIJKL"))
    assert headline(d) == "Week 7"
    assert any("bench the 2 weakest" in s for s in lines(d))


def test_playoff_periods_and_team_games():
    assert playoff_periods(19) == (20, 21, 22)
    assert playoff_periods(22) == ()
    sched = pd.DataFrame(
        [
            {"date_utc": "2027-03-09T00:00:00", "home_team": "OKC", "away_team": "ORL"},
            {"date_utc": "2027-03-11T00:00:00", "home_team": "OKC", "away_team": "BOS"},
            {"date_utc": "2027-03-16T00:00:00", "home_team": "ORL", "away_team": "OKC"},
        ]
    )
    sp = spans("2026-27", (20, 21))
    assert [s.period for s in sp] == [20, 21]
    games = team_games(sched, "2026-27", (20, 21))
    assert (sp[0].start, sp[0].end) == ("2027-03-08", "2027-03-14")
    # 00:00 UTC is the previous US evening: Mar 8 and Mar 10 fall in week 20, Mar 15 in week 21
    assert games == {"BOS": [1, 0], "OKC": [2, 1], "ORL": [1, 1]}
    assert team_games(None, "2026-27", (20,)) == {}
