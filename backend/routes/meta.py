"""Public metadata: states, seasons, crop catalogue summary, thresholds and health check."""
from datetime import datetime, timezone

from fastapi import APIRouter
from sqlalchemy import text

from backend.core.config import settings
from backend.core.deps import DbSession
from backend.services import data_loader
from backend.services import image_diagnosis

router = APIRouter(prefix="/api", tags=["meta"])


@router.get("/health")
def health(db: DbSession):
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "app": settings.app_name,
        "environment": settings.environment,
        "database": "ok" if db_ok else "error",
        "time_utc": datetime.now(timezone.utc).isoformat(),
        "weather_live_enabled": settings.weather_live_enabled,
        "market_live_enabled": settings.market_live_enabled,
        "llm_configured": settings.llm_enabled,
        "leaf_model": image_diagnosis.model_status(),
    }


@router.get("/meta")
def meta():
    regions = data_loader.regions()
    catalog = data_loader.crops()
    markets = data_loader.market_config()
    return {
        "app_name": "Smart Farmer",
        "tagline": "From Seed Selection to Smart Selling",
        "states": [
            {"name": s["name"], "lat": s["lat"], "lon": s["lon"], "districts": s["districts"], "climate": s.get("climate", {})}
            for s in regions["states"]
        ],
        "seasons": regions["seasons"],
        "climate_note": regions["meta"].get("climate_note", ""),
        "crops": [
            {
                "slug": c["slug"],
                "name": c["name"],
                "local_names": c.get("local_names", []),
                "category": c.get("category"),
                "commodity": c.get("commodity"),
                "default_variety": c.get("default_variety"),
                "image": c.get("image", ""),
                "description": c.get("description", ""),
                "duration_min_days": c.get("duration_min_days"),
                "duration_max_days": c.get("duration_max_days"),
                "seasons": c.get("seasons", []),
                "water_requirement": c.get("water_requirement"),
            }
            for c in catalog
        ],
        "commodities": [
            {"name": c["name"], "crop_slug": c.get("crop_slug"), "varieties": [v["name"] for v in c.get("varieties", [])]}
            for c in markets["commodities"]
        ],
        "markets_count": len(markets["markets"]),
        "thresholds": {
            "stable_pct": settings.price_slight_threshold_pct,
            "trend_pct": settings.price_trend_threshold_pct,
            "labels": {
                "stable": f"Stable: change within ±{settings.price_slight_threshold_pct}%",
                "slight": f"Slightly up/down: ±{settings.price_slight_threshold_pct}% to ±{settings.price_trend_threshold_pct}%",
                "trend": f"Rising/Falling: change beyond ±{settings.price_trend_threshold_pct}%",
            },
        },
        "defaults": {
            "transport_rate_per_quintal_per_km": settings.default_transport_rate,
            "loading_cost_per_quintal": settings.default_loading_cost,
            "market_charge_pct": settings.default_market_charge_pct,
            "forecast_horizon_days": 14,
        },
        "units": {
            "weight": "1 quintal = 100 kg",
            "prices": "₹ per quintal",
            "area_units": [
                {"key": "acre", "label": "Acre"},
                {"key": "hectare", "label": "Hectare"},
                {"key": "bigha", "label": "Bigha (local unit, approx. 0.625 acre)"},
                {"key": "guntha", "label": "Guntha (0.25 acre)"},
            ],
        },
        "features": {
            "weather_live_enabled": settings.weather_live_enabled,
            "market_live_enabled": settings.market_live_enabled,
            "llm_configured": settings.llm_enabled,
            "leaf_model_available": image_diagnosis.model_status()["available"],
        },
    }
