from __future__ import annotations

from dataclasses import asdict

from fastapi import APIRouter, Depends, Query

from app.analytics import rating
from app.api.deps import get_db, get_layout, get_namespace
from app.api.envelope import ok
from app.api.params import validate_season
from app.data.manifest import Manifest

router = APIRouter(prefix="/api/ratings", tags=["ratings"])


@router.get("/nba")
def nba(
    season: str | None = Query(None, description="Regular season to rate (default: the latest)"),
    db=Depends(get_db),
    layout=Depends(get_layout),
    ns=Depends(get_namespace),
):
    requested = validate_season(season) if season else None
    generated_at = Manifest.load(layout).generated_at
    season, ratings = rating.cached_nba_ratings(db, ns.namespace, generated_at, requested)
    source = "demo" if ns.is_demo else "derived:balanced-lens"
    fetched_at = generated_at.isoformat() if generated_at else None
    rows = [{**asdict(r), "source": source, "fetched_at": fetched_at} for r in ratings]
    meta = {
        "season": season,
        "season_type": rating.SEASON_TYPE,
        "lens": rating.LENS,
        "min_gp": rating.MIN_GP,
        "min_minutes": int(rating.MIN_MINUTES),
        "population_size": sum(
            1 for r in ratings if r.ovr is not None or r.reason == rating.MISSING_COMPONENTS
        ),
        "method": rating.METHOD,
    }
    return ok(rows, meta)
