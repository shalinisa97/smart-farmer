"""Small shared helpers for the market intelligence modules (no heavy imports, no cycles)."""
from __future__ import annotations

import math
from datetime import date

from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.models import MarketPrice

TREND_LABELS = {
    "stable": "Stable",
    "slight_up": "Slightly Rising",
    "slight_down": "Slightly Falling",
    "rising": "Rising",
    "falling": "Falling",
    "unknown": "No prior data",
}


def pct_change(current: float | None, previous: float | None) -> float | None:
    if current is None or previous in (None, 0):
        return None
    return round((current - previous) / previous * 100.0, 2)


def classify_change(pct: float | None) -> dict:
    """Classify a percentage change with configurable thresholds (defaults: 0.5% / 2.0%).

    |change| <= slight  -> Stable
    slight < |change| < trend -> Slightly Rising / Slightly Falling
    |change| >= trend -> Rising / Falling
    """
    slight = float(settings.price_slight_threshold_pct)
    trend = float(settings.price_trend_threshold_pct)
    if pct is None:
        return {"key": "unknown", "label": TREND_LABELS["unknown"], "tone": "neutral"}
    value = round(float(pct), 2)
    if abs(value) <= slight:
        return {"key": "stable", "label": TREND_LABELS["stable"], "tone": "neutral"}
    if abs(value) < trend:
        return {
            "key": "slight_up" if value > 0 else "slight_down",
            "label": TREND_LABELS["slight_up" if value > 0 else "slight_down"],
            "tone": "up",
        }
    return {
        "key": "rising" if value > 0 else "falling",
        "label": TREND_LABELS["rising" if value > 0 else "falling"],
        "tone": "up" if value > 0 else "down",
    }


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlambda / 2) ** 2
    return round(2 * r * math.asin(min(1.0, math.sqrt(a))), 1)


def month_name(m: int) -> str:
    return date(2000, m, 1).strftime("%B")


def select_series(
    db: Session, commodity: str, variety: str, market: str, min_points: int = 1, basis: str | None = None
) -> tuple[list[MarketPrice], str]:
    """Return the price observations for one commodity-variety-market series and the basis used.

    Live (data.gov.in) rows are preferred when they exist for the exact series and reach
    `min_points`; otherwise the demonstration dataset is used so every screen has data.
    The returned basis always tells the caller which one was used.
    """
    q = db.query(MarketPrice).filter(
        MarketPrice.commodity == commodity,
        MarketPrice.variety == variety,
        MarketPrice.market == market,
    )
    if basis in (None, "live"):
        live = q.filter(MarketPrice.is_demo.is_(False)).order_by(MarketPrice.price_date.asc()).all()
        if len(live) >= min_points:
            return live, "live"
        if basis == "live":
            return [], "live"
    demo = (
        db.query(MarketPrice)
        .filter(
            MarketPrice.commodity == commodity,
            MarketPrice.variety == variety,
            MarketPrice.market == market,
            MarketPrice.is_demo.is_(True),
        )
        .order_by(MarketPrice.price_date.asc())
        .all()
    )
    return demo, "demo"
