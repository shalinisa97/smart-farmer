"""Crop threat intelligence: transparent risk scoring from the threat library, crop stage and weather.

Risk score (0-95) = base risk (low 28 / medium 45 / high 60)
                    + 10 if the crop is inside the threat's usual stage window, otherwise -18
                    + 7 for each weather condition that is met by the 7-day forecast summary.
Levels: High >= 65, Medium >= 45, Low below 45. Every point is explained in `triggered_by`.
No pesticide doses or product recommendations are ever produced.
"""
from __future__ import annotations

from datetime import date

from sqlalchemy.orm import Session

from backend.models import Farm, FarmerCrop, ThreatAlert, User
from backend.services import data_loader, weather_service, weather_context
from backend.services.crop_stages import stage_for_das, stage_progress
from backend.utils.time import today_ist, utcnow

BASE_RISK = {"low": 28, "medium": 45, "high": 60}
THREAT_SAFETY_NOTE = (
    "Smart Farmer explains symptoms, causes, prevention and safe next steps only. It does not recommend pesticide "
    "products or doses. Before using any chemical, confirm with your KVK or extension officer and follow the product "
    "label exactly."
)


def _level(score: int) -> str:
    if score >= 65:
        return "High"
    if score >= 45:
        return "Medium"
    return "Low"


def _condition_points(conditions: dict, weather: dict) -> tuple[int, list[str]]:
    points = 0
    triggered: list[str] = []
    avg_temp = weather.get("avg_temp")
    humidity = weather.get("avg_humidity")
    rain_7d = weather.get("rain_7d")
    for key, val in (conditions or {}).items():
        hit = False
        text = None
        if key == "temp_min" and avg_temp is not None:
            hit = avg_temp >= val
            text = f"7-day average temperature (~{avg_temp}°C) is at or above {val}°C, within the range this problem prefers."
        elif key == "temp_max" and avg_temp is not None:
            hit = avg_temp <= val
            text = f"7-day average temperature (~{avg_temp}°C) is at or below {val}°C, within the range this problem prefers."
        elif key == "humidity_min" and humidity is not None:
            hit = humidity >= val
            text = f"7-day average humidity (~{humidity}%) is at or above {val}%, which favours this problem."
        elif key == "humidity_max" and humidity is not None:
            hit = humidity <= val
            text = f"7-day average humidity (~{humidity}%) is at or below {val}%, which favours this problem."
        elif key == "rain_7d_min" and rain_7d is not None:
            hit = rain_7d >= val
            text = f"Rain expected in the next 7 days (~{rain_7d} mm) is at or above {val} mm, which favours this problem."
        elif key == "rain_7d_max" and rain_7d is not None:
            hit = rain_7d <= val
            text = f"Rain expected in the next 7 days (~{rain_7d} mm) is at or below {val} mm, which favours this problem."
        if hit and text:
            points += 7
            triggered.append(text)
    return points, triggered


def _score_threat(threat: dict, das: int | None, weather: dict) -> dict:
    score = BASE_RISK.get(str(threat.get("base_risk", "medium")).lower(), 45)
    triggered: list[str] = []
    stage_from = int(threat.get("stage_from", 0))
    stage_to = int(threat.get("stage_to", 9999))
    in_window = das is not None and stage_from <= das <= stage_to
    if das is not None:
        if in_window:
            score += 10
            triggered.append(f"Crop is inside the usual risk window for this problem (day {stage_from}–{stage_to} after sowing; today is day {das}).")
        else:
            score -= 18
            triggered.append(f"Crop is outside the usual risk window (day {stage_from}–{stage_to} after sowing; today is day {das}).")
    weather_points, weather_notes = _condition_points(threat.get("conditions") or {}, weather or {})
    score += weather_points
    triggered.extend(weather_notes)
    score = max(0, min(95, int(round(score))))
    level = _level(score)
    return {
        "code": threat["code"],
        "name": threat["name"],
        "category": threat["category"],
        "risk_level": level,
        "risk_score": score,
        "status": "active" if score >= 45 else "resolved",
        "base_risk": threat.get("base_risk"),
        "stage_from": stage_from,
        "stage_to": stage_to,
        "in_stage_window": in_window,
        "summary": threat.get("summary", ""),
        "symptoms": threat.get("symptoms") or [],
        "causes": threat.get("causes") or [],
        "prevention": threat.get("prevention") or [],
        "next_steps": threat.get("next_steps") or [],
        "condition_notes": threat.get("condition_notes", ""),
        "triggered_by": triggered,
    }


def threats_for_crop(slug: str, das: int | None, weather_summary: dict | None) -> list[dict]:
    applicable = [t for t in data_loader.threats() if "*" in (t.get("crops") or []) or slug in (t.get("crops") or [])]
    scored = [_score_threat(t, das, weather_summary or {}) for t in applicable]
    scored.sort(key=lambda x: (-x["risk_score"], x["name"]))
    return scored


def weather_summary_for(db: Session, farm: Farm | None, fallback_state: str | None = None) -> tuple[dict, dict | None]:
    try:
        data = weather_context.get_cached_forecast(db, farm, fallback_state=fallback_state, persist=False)
        return weather_service.summarise(data), data
    except Exception:
        return {}, None


def assess_crop(
    db: Session,
    farmer_crop: FarmerCrop,
    weather: dict | None = None,
    persist: bool = True,
) -> dict:
    """Score every applicable threat for one crop on a given date, optionally upserting ThreatAlert rows."""
    crops = data_loader.crops_by_slug()
    crop_data = crops.get(farmer_crop.crop.slug if farmer_crop.crop else "")
    slug = farmer_crop.crop.slug if farmer_crop.crop else ""
    today = today_ist()
    das = (today - farmer_crop.sowing_date).days if farmer_crop.sowing_date else None
    stage = stage_for_das(crop_data, das) if crop_data else None
    scored = threats_for_crop(slug, das, weather or {}) if slug else []

    if persist:
        existing = {
            a.threat_code: a for a in db.query(ThreatAlert).filter(ThreatAlert.farmer_crop_id == farmer_crop.id).all()
        }
        now = utcnow()
        for t in scored:
            row = existing.get(t["code"])
            if row is None:
                row = ThreatAlert(
                    user_id=farmer_crop.user_id,
                    farm_id=farmer_crop.farm_id,
                    farmer_crop_id=farmer_crop.id,
                    threat_code=t["code"],
                    threat_name=t["name"],
                    category=t["category"],
                    created_at=now,
                )
                db.add(row)
                existing[t["code"]] = row
            row.risk_level = t["risk_level"]
            row.risk_score = t["risk_score"]
            row.summary = t["summary"]
            row.symptoms = t["symptoms"]
            row.causes = t["causes"]
            row.prevention = t["prevention"]
            row.next_steps = t["next_steps"]
            row.triggered_by = t["triggered_by"]
            row.stage = stage["name"] if stage else None
            row.status = t["status"]
            row.updated_at = now
            row.farm_id = farmer_crop.farm_id
        # Remove alerts for threats that are no longer relevant to this crop at all (none in normal use).
        codes = {t["code"] for t in scored}
        for code, row in existing.items():
            if code not in codes:
                db.delete(row)
        db.commit()

    return {
        "farmer_crop_id": farmer_crop.id,
        "crop": {
            "slug": slug,
            "name": crop_data["name"] if crop_data else slug,
            "image": crop_data.get("image") if crop_data else None,
            "variety": farmer_crop.variety,
            "sowing_date": farmer_crop.sowing_date.isoformat() if farmer_crop.sowing_date else None,
            "status": farmer_crop.status,
        },
        "days_after_sowing": das,
        "stage": stage["name"] if stage else None,
        "stage_progress": stage_progress(crop_data, das) if crop_data else None,
        "weather_used": weather or None,
        "threats": scored,
        "safety_note": THREAT_SAFETY_NOTE,
        "assessed_on": today.isoformat(),
    }


def _crop_summary(farmer_crop: FarmerCrop) -> dict:
    crop = farmer_crop.crop
    crop_data = data_loader.crops_by_slug().get(crop.slug) if crop else None
    das = (today_ist() - farmer_crop.sowing_date).days if farmer_crop.sowing_date else None
    stage = stage_for_das(crop_data, das) if crop_data else None
    return {
        "farmer_crop_id": farmer_crop.id,
        "slug": crop.slug if crop else None,
        "name": crop.name if crop else None,
        "image": crop.image if crop else None,
        "variety": farmer_crop.variety,
        "sowing_date": farmer_crop.sowing_date.isoformat() if farmer_crop.sowing_date else None,
        "status": farmer_crop.status,
        "days_after_sowing": das,
        "stage": stage["name"] if stage else None,
    }


def get_crop_threats(
    db: Session, user: User, farm: Farm | None, farmer_crop_id: int | None = None, refresh: bool = True
) -> dict:
    q = db.query(FarmerCrop).filter(FarmerCrop.user_id == user.id)
    if farmer_crop_id is not None:
        q = q.filter(FarmerCrop.id == farmer_crop_id)
    crops = q.order_by(FarmerCrop.status.asc(), FarmerCrop.id.asc()).all()
    weather, weather_data = (weather_summary_for(db, farm, user.state) if refresh and crops else ({}, None))
    results = []
    for fc in crops:
        if refresh and fc.status == "active":
            assessed = assess_crop(db, fc, weather=weather, persist=True)
            results.append(assessed)
        else:
            stored = db.query(ThreatAlert).filter(ThreatAlert.farmer_crop_id == fc.id).order_by(ThreatAlert.risk_score.desc()).all()
            results.append(
                {
                    "farmer_crop_id": fc.id,
                    "crop": {
                        "slug": fc.crop.slug if fc.crop else None,
                        "name": fc.crop.name if fc.crop else None,
                        "image": fc.crop.image if fc.crop else None,
                        "variety": fc.variety,
                        "sowing_date": fc.sowing_date.isoformat() if fc.sowing_date else None,
                        "status": fc.status,
                    },
                    "days_after_sowing": (today_ist() - fc.sowing_date).days if fc.sowing_date else None,
                    "stage": stored[0].stage if stored else None,
                    "stage_progress": None,
                    "weather_used": weather or None,
                    "threats": [
                        {
                            "code": a.threat_code,
                            "name": a.threat_name,
                            "category": a.category,
                            "risk_level": a.risk_level,
                            "risk_score": a.risk_score,
                            "status": a.status,
                            "summary": a.summary,
                            "symptoms": a.symptoms,
                            "causes": a.causes,
                            "prevention": a.prevention,
                            "next_steps": a.next_steps,
                            "triggered_by": a.triggered_by,
                        }
                        for a in stored
                    ],
                    "safety_note": THREAT_SAFETY_NOTE,
                    "assessed_on": today_ist().isoformat(),
                }
            )
    active_alerts = []
    for res in results:
        for t in res["threats"]:
            if t["risk_level"] in ("High", "Medium"):
                active_alerts.append(
                    {
                        "farmer_crop_id": res["farmer_crop_id"],
                        "crop_name": res["crop"]["name"],
                        "crop_slug": res["crop"]["slug"],
                        "threat_code": t["code"],
                        "threat_name": t["name"],
                        "risk_level": t["risk_level"],
                        "risk_score": t["risk_score"],
                    }
                )
    active_alerts.sort(key=lambda x: -x["risk_score"])
    return {
        "crops": results,
        "active_alerts": active_alerts,
        "weather_used": weather or None,
        "weather_is_demo": bool(weather_data.get("is_demo")) if weather_data else None,
        "weather_source": weather_data.get("source") if weather_data else None,
        "scoring_method": (
            "Risk score (0–95) = base risk (low 28 / medium 45 / high 60) + 10 when the crop is inside the threat's "
            "stage window (−18 outside) + 7 for each weather condition met in the 7-day forecast. Levels: High ≥ 65, Medium ≥ 45."
        ),
        "safety_note": THREAT_SAFETY_NOTE,
    }


def get_library(crop_slug: str | None = None) -> list[dict]:
    crops = data_loader.crops_by_slug()
    out = []
    for t in data_loader.threats():
        codes = t.get("crops") or []
        generic = "*" in codes
        if crop_slug and not generic and crop_slug not in codes:
            continue
        out.append(
            {
                **t,
                "generic": generic,
                "crop_names": ["All crops (general problem)"] if generic else [crops[c]["name"] for c in codes if c in crops],
            }
        )
    return out
