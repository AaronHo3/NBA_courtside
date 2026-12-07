from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.analytics import rating, rating_trend
from app.api.deps import get_db, get_layout, get_namespace
from app.api.envelope import ok
from app.data.manifest import Manifest

router = APIRouter(prefix="/api/trends", tags=["trends"])

NO_LOGS = "no game logs for this season"


@router.get("/nba")
def nba(
    season: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    db=Depends(get_db),
    layout=Depends(get_layout),
    ns=Depends(get_namespace),
):
    """NBA OVR trend per game date (rebuilt from game logs; plus/minus stands in for net rating)."""
    generated_at = Manifest.load(layout).generated_at
    seasons = rating_trend.trend_seasons(db)
    chosen = season or (seasons[0] if seasons else None)
    dates, trends = (
        rating_trend.cached_nba_trend(db, ns.namespace, generated_at, chosen)
        if chosen
        else ([], [])
    )
    source = "demo" if ns.is_demo else "derived:balanced-lens-trend"
    fetched_at = generated_at.isoformat() if generated_at else None
    rows = [
        {
            "player_id": t.player_id,
            "name": t.name,
            "team": t.team,
            "positions": list(t.positions),
            "points": [{"date": p.date.isoformat(), "ovr": p.ovr} for p in t.points],
            "source": source,
            "fetched_at": fetched_at,
        }
        for t in trends
    ]
    iso = [d.isoformat() for d in dates]
    meta = {
        "season": chosen,
        "seasons": seasons,
        "season_type": rating.SEASON_TYPE,
        "dates": iso,
        "latest_date": iso[-1] if iso else None,
        "label": rating_trend.LABEL,
        "min_gp": rating.MIN_GP,
        "min_minutes": int(rating.MIN_MINUTES),
        "reason": None if rows else NO_LOGS,
    }
    return ok(rows, meta)
