"""Short-lived in-memory cache around the weather service.

Weather pages persist their own snapshot; dashboards, threat assessment, notifications and the
chatbot share this cached forecast so a page load does not trigger several live weather calls.
"""
from __future__ import annotations

import time

from sqlalchemy.orm import Session

from backend.models import Farm
from backend.services import weather_service

CACHE_TTL_SECONDS = 20 * 60
_CACHE: dict[tuple, tuple[float, dict]] = {}


def clear_cache() -> None:
    _CACHE.clear()


def get_cached_forecast(
    db: Session, farm: Farm | None, fallback_state: str | None = None, persist: bool = False, ttl: int = CACHE_TTL_SECONDS
) -> dict:
    try:
        loc = weather_service.resolve_location(farm, fallback_state=fallback_state)
        key = (round(float(loc["lat"]), 3), round(float(loc["lon"]), 3))
    except Exception:
        key = ("unknown", farm.state if farm else (fallback_state or ""))
    now = time.time()
    hit = _CACHE.get(key)
    if hit and now - hit[0] < ttl:
        return hit[1]
    data = weather_service.get_forecast(db, farm, fallback_state=fallback_state, persist=persist)
    _CACHE[key] = (now, data)
    return data
