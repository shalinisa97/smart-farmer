"""Weather intelligence: forecast, 7-day summary and crop-stage-aware advisories."""
from fastapi import APIRouter, HTTPException, Query, status

from backend.core.deps import CurrentUser, DbSession
from backend.models import FarmerCrop
from backend.routes.common import get_farm
from backend.services import data_loader, weather_service
from backend.utils.time import today_ist

router = APIRouter(prefix="/api/weather", tags=["weather"])


@router.get("")
def weather(
    user: CurrentUser,
    db: DbSession,
    force_demo: bool = Query(False, description="Skip the live provider and return the labelled demonstration forecast."),
    days: int = Query(7, ge=1, le=7),
):
    farm = get_farm(db, user)
    forecast = weather_service.get_forecast(db, farm, fallback_state=user.state, persist=True, force_demo=force_demo)
    summary = weather_service.summarise({**forecast, "daily": (forecast.get("daily") or [])[:days]})
    crops = (
        db.query(FarmerCrop)
        .filter(FarmerCrop.user_id == user.id, FarmerCrop.status == "active")
        .order_by(FarmerCrop.id.asc())
        .all()
    )
    today = today_ist()
    crops_by_slug = data_loader.crops_by_slug()
    advisories_by_crop = []
    for fc in crops:
        crop = fc.crop
        cd = crops_by_slug.get(crop.slug) if crop else None
        das = (today - fc.sowing_date).days if fc.sowing_date else None
        advisories_by_crop.append(
            {
                "farmer_crop_id": fc.id,
                "crop_name": crop.name if crop else "Crop",
                "crop_slug": crop.slug if crop else None,
                "image": crop.image if crop else None,
                "stage": weather_service.stage_name_for_das(cd, das) if cd and das is not None else None,
                "days_after_sowing": das,
                "advisories": weather_service.build_advisories(forecast, cd, das),
            }
        )
    general_advisories = weather_service.build_advisories(forecast, None, None)
    data = {**forecast, "daily": (forecast.get("daily") or [])[:days]}
    return {
        "forecast": data,
        "summary": summary,
        "advisories_by_crop": advisories_by_crop,
        "general_advisories": general_advisories,
        "location": forecast.get("location"),
        "is_demo": bool(forecast.get("is_demo")),
        "source": forecast.get("source"),
        "source_note": (
            "This is a simulated demonstration forecast because the live Open-Meteo service could not be reached. "
            "Do not use it for real spraying, irrigation or harvest decisions."
            if forecast.get("is_demo")
            else "Live forecast from Open-Meteo for the resolved farm location."
        ),
        "advisory_method": (
            "Advisories are rule-based checks on the 7-day forecast: heavy rain (≥25 mm/day, or ≥85% probability with ≥12 mm), "
            "heat (≥35°C), cold (≤10°C), strong wind (≥35 km/h), high humidity (≥85% average), dry spells and sudden temperature "
            "swings. Crop-specific guidance appears when you have an active crop with a sowing date."
        ),
        "disclaimer": (
            "Weather forecasts are uncertain and can change. Advisories are general guidance, not a guarantee of field "
            "conditions. For major decisions, also check the India Meteorological Department (IMD) bulletin and local advice."
        ),
        "generated_at": today.isoformat(),
    }


@router.get("/demo")
def weather_demo(user: CurrentUser, db: DbSession):
    """Always returns the clearly-labelled demonstration forecast (useful offline / for evaluation)."""
    return weather(user, db, force_demo=True, days=7)
