"""Crop health & progress tracking, task management and the farmer dashboard summary."""
from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy.orm import Session

from backend.models import CropGrowthRecord, Farm, FarmerCrop, FarmingTask, User
from backend.services import calendar_service, data_loader
from backend.services.crop_engine import to_acres
from backend.services.crop_stages import stage_for_das, stage_progress
from backend.utils.time import today_ist, utcnow

TASK_CATEGORIES = (
    "land_preparation",
    "sowing",
    "irrigation",
    "nutrient",
    "weed",
    "pest",
    "disease",
    "weather",
    "harvest",
    "post_harvest",
    "general",
)


# ---------------------------------------------------------------------------------------------
# Growth records
# ---------------------------------------------------------------------------------------------
def serialize_record(r: CropGrowthRecord) -> dict:
    return {
        "id": r.id,
        "farmer_crop_id": r.farmer_crop_id,
        "recorded_at": r.recorded_at.isoformat(),
        "stage": r.stage,
        "plant_height_cm": r.plant_height_cm,
        "irrigation_done": r.irrigation_done,
        "fertilizer_applied": r.fertilizer_applied,
        "pest_observation": r.pest_observation,
        "disease_symptoms": r.disease_symptoms,
        "notes": r.notes,
        "photo_url": r.photo_url,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


def add_growth_record(db: Session, user: User, farmer_crop: FarmerCrop, payload: dict) -> CropGrowthRecord:
    if farmer_crop.user_id != user.id:
        raise ValueError("Crop not found in your account.")
    recorded_at = payload.get("recorded_at") or today_ist()
    if recorded_at > today_ist():
        raise ValueError("The observation date cannot be in the future.")
    if farmer_crop.sowing_date and recorded_at < farmer_crop.sowing_date:
        raise ValueError("The observation date cannot be before the sowing date.")
    crop_data = data_loader.crops_by_slug().get(farmer_crop.crop.slug if farmer_crop.crop else "")
    stage = payload.get("stage")
    if not stage and crop_data and farmer_crop.sowing_date:
        st = stage_for_das(crop_data, (recorded_at - farmer_crop.sowing_date).days)
        stage = st["name"] if st else None
    height = payload.get("plant_height_cm")
    if height is not None and float(height) < 0:
        raise ValueError("Plant height cannot be negative.")
    row = CropGrowthRecord(
        farmer_crop_id=farmer_crop.id,
        user_id=user.id,
        recorded_at=recorded_at,
        stage=stage,
        plant_height_cm=float(height) if height not in (None, "") else None,
        irrigation_done=bool(payload.get("irrigation_done", False)),
        fertilizer_applied=(payload.get("fertilizer_applied") or "").strip() or None,
        pest_observation=(payload.get("pest_observation") or "").strip() or None,
        disease_symptoms=(payload.get("disease_symptoms") or "").strip() or None,
        notes=(payload.get("notes") or "").strip() or None,
        photo_url=payload.get("photo_url") or None,
        created_at=utcnow(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    farmer_crop.updated_at = utcnow()
    db.commit()
    return row


def update_growth_record(db: Session, user: User, record_id: int, payload: dict) -> CropGrowthRecord:
    row = db.query(CropGrowthRecord).filter(CropGrowthRecord.id == record_id, CropGrowthRecord.user_id == user.id).first()
    if not row:
        raise ValueError("Growth record not found.")
    if payload.get("recorded_at") is not None:
        if payload["recorded_at"] > today_ist():
            raise ValueError("The observation date cannot be in the future.")
        row.recorded_at = payload["recorded_at"]
    for field in ("plant_height_cm",):
        if field in payload:
            val = payload[field]
            if val is None or val == "":
                row.plant_height_cm = None
            else:
                if float(val) < 0:
                    raise ValueError("Plant height cannot be negative.")
                row.plant_height_cm = float(val)
    if "irrigation_done" in payload and payload["irrigation_done"] is not None:
        row.irrigation_done = bool(payload["irrigation_done"])
    for field in ("stage", "fertilizer_applied", "pest_observation", "disease_symptoms", "notes", "photo_url"):
        if field in payload:
            val = payload[field]
            if isinstance(val, str):
                val = val.strip() or None
            setattr(row, field, val)
    db.commit()
    db.refresh(row)
    return row


def delete_growth_record(db: Session, user: User, record_id: int) -> bool:
    row = db.query(CropGrowthRecord).filter(CropGrowthRecord.id == record_id, CropGrowthRecord.user_id == user.id).first()
    if not row:
        return False
    db.delete(row)
    db.commit()
    return True


# ---------------------------------------------------------------------------------------------
# Tasks
# ---------------------------------------------------------------------------------------------
def _task_urgency(t: FarmingTask, today: date) -> tuple[str, int | None]:
    if t.status == "completed":
        return "completed", None
    days = (t.due_date - today).days
    if days < 0:
        return "overdue", days
    if days == 0:
        return "today", 0
    if days <= 2:
        return "soon", days
    return "upcoming", days


def serialize_task(t: FarmingTask, today: date, crop_name: str | None = None) -> dict:
    urgency, days = _task_urgency(t, today)
    return {
        "id": t.id,
        "farmer_crop_id": t.farmer_crop_id,
        "crop_name": crop_name,
        "title": t.title,
        "description": t.description,
        "category": t.category,
        "stage": t.stage,
        "due_date": t.due_date.isoformat(),
        "status": t.status,
        "is_auto": t.is_auto,
        "days_until_due": days,
        "urgency": urgency,
        "completed_at": t.completed_at.isoformat() if t.completed_at else None,
    }


def add_manual_task(db: Session, user: User, farmer_crop: FarmerCrop, payload: dict) -> FarmingTask:
    if farmer_crop.user_id != user.id:
        raise ValueError("Crop not found in your account.")
    title = (payload.get("title") or "").strip()
    if not title:
        raise ValueError("Enter a title for the task.")
    row = FarmingTask(
        farmer_crop_id=farmer_crop.id,
        user_id=user.id,
        title=title[:200],
        description=(payload.get("description") or "").strip() or None,
        category=payload.get("category") or "general",
        stage=payload.get("stage"),
        due_date=payload.get("due_date") or today_ist(),
        status="pending",
        is_auto=False,
        auto_key=None,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def toggle_task(db: Session, user: User, task_id: int, completed: bool | None = None) -> FarmingTask:
    row = db.query(FarmingTask).filter(FarmingTask.id == task_id, FarmingTask.user_id == user.id).first()
    if not row:
        raise ValueError("Task not found.")
    target = (not (row.status == "completed")) if completed is None else bool(completed)
    row.status = "completed" if target else "pending"
    row.completed_at = utcnow() if target else None
    db.commit()
    db.refresh(row)
    return row


def delete_task(db: Session, user: User, task_id: int) -> bool:
    row = db.query(FarmingTask).filter(FarmingTask.id == task_id, FarmingTask.user_id == user.id).first()
    if not row:
        return False
    db.delete(row)
    db.commit()
    return True


def _crop_name_map(db: Session, user: User) -> dict[int, str]:
    rows = db.query(FarmerCrop).filter(FarmerCrop.user_id == user.id).all()
    return {fc.id: (fc.crop.name if fc.crop is not None else "Crop") for fc in rows}


def list_tasks(
    db: Session,
    user: User,
    status: str | None = None,
    farmer_crop_id: int | None = None,
    include_past_days: int | None = None,
) -> dict:
    today = today_ist()
    q = db.query(FarmingTask).filter(FarmingTask.user_id == user.id)
    if farmer_crop_id is not None:
        q = q.filter(FarmingTask.farmer_crop_id == farmer_crop_id)
    rows = q.order_by(FarmingTask.due_date.asc(), FarmingTask.id.asc()).all()
    names = _crop_name_map(db, user)
    items = [serialize_task(t, today, names.get(t.farmer_crop_id)) for t in rows]
    if status in ("pending", "completed"):
        items = [t for t in items if t["status"] == status]
    if include_past_days is not None and status is None:
        cutoff = (today - timedelta(days=include_past_days)).isoformat()
        items = [t for t in items if t["status"] == "pending" or (t["due_date"] and t["due_date"] >= cutoff)]
    pending = [t for t in items if t["status"] == "pending"]
    completed = [t for t in items if t["status"] == "completed"]
    ordered = sorted(pending, key=lambda t: (t["due_date"], t["id"])) + sorted(
        completed, key=lambda t: (t["completed_at"] or ""), reverse=True
    )
    return {
        "tasks": ordered,
        "counts": {
            "total": len(items),
            "pending": len(pending),
            "completed": len(completed),
            "overdue": sum(1 for t in pending if t["urgency"] == "overdue"),
            "today": sum(1 for t in pending if t["urgency"] == "today"),
            "due_soon": sum(1 for t in pending if t["urgency"] == "soon"),
        },
        "today": today.isoformat(),
    }


# ---------------------------------------------------------------------------------------------
# Field activity score
# ---------------------------------------------------------------------------------------------
def compute_field_activity(
    farmer_crop: FarmerCrop, crop_data: dict | None, records: list[CropGrowthRecord], tasks: list[FarmingTask], today: date
) -> dict:
    components: list[dict] = []
    das = (today - farmer_crop.sowing_date).days if farmer_crop.sowing_date else None

    # 1) Task completion (50 points) — only once at least one task is due
    due_tasks = [t for t in tasks if t.due_date <= today]
    if due_tasks:
        done = [t for t in due_tasks if t.status == "completed"]
        ratio = len(done) / len(due_tasks)
        components.append(
            {
                "key": "tasks",
                "label": "Due tasks completed",
                "max_points": 50,
                "earned_points": round(50 * ratio, 1),
                "ratio": round(ratio, 3),
                "applicable": True,
                "detail": f"{len(done)} of {len(due_tasks)} tasks due on or before today are marked complete.",
            }
        )
    else:
        components.append(
            {
                "key": "tasks",
                "label": "Due tasks completed",
                "max_points": 50,
                "earned_points": 0,
                "ratio": None,
                "applicable": False,
                "detail": "No tasks have fallen due yet — this part of the score starts with your first task.",
            }
        )

    # 2) Regular field logging (30 points) — distinct weeks with an observation in the last 4 weeks
    if das is not None and das < 0:
        components.append(
            {
                "key": "logging",
                "label": "Regular field observations",
                "max_points": 30,
                "earned_points": 0,
                "ratio": None,
                "applicable": False,
                "detail": "Sowing is still in the future, so field logging has not started.",
            }
        )
        components.append(
            {
                "key": "scouting",
                "label": "Pest & disease scouting notes",
                "max_points": 20,
                "earned_points": 0,
                "ratio": None,
                "applicable": False,
                "detail": "Scouting starts after sowing.",
            }
        )
    else:
        window_start = today - timedelta(days=27)
        weeks = {
            r.recorded_at.isocalendar()[:2]
            for r in records
            if window_start <= r.recorded_at <= today
        }
        ratio = min(1.0, len(weeks) / 4.0)
        components.append(
            {
                "key": "logging",
                "label": "Regular field observations",
                "max_points": 30,
                "earned_points": round(30 * ratio, 1),
                "ratio": round(ratio, 3),
                "applicable": True,
                "detail": f"You logged field observations in {len(weeks)} of the last 4 weeks (4 distinct weeks = full points).",
            }
        )
        recent_14 = today - timedelta(days=13)
        recent_30 = today - timedelta(days=29)
        scouting_dates = sorted(
            [
                r.recorded_at
                for r in records
                if (r.pest_observation or "").strip() or (r.disease_symptoms or "").strip()
            ],
            reverse=True,
        )
        if scouting_dates and scouting_dates[0] >= recent_14:
            pts, detail = 20, f"Last pest/disease scouting note was on {scouting_dates[0].strftime('%d %b')} (within the last 14 days)."
        elif scouting_dates and scouting_dates[0] >= recent_30:
            pts, detail = 10, f"Last scouting note was on {scouting_dates[0].strftime('%d %b')} — more than 14 days ago. Scout again this week."
        else:
            pts, detail = 0, "No pest or disease observations recorded in the last 30 days. Walk the field and log what you see."
        components.append(
            {
                "key": "scouting",
                "label": "Pest & disease scouting notes",
                "max_points": 20,
                "earned_points": pts,
                "ratio": round(pts / 20, 3),
                "applicable": True,
                "detail": detail,
            }
        )

    applicable = [c for c in components if c["applicable"]]
    max_points = sum(c["max_points"] for c in applicable)
    earned = sum(c["earned_points"] for c in applicable)
    score = round(100 * earned / max_points) if max_points else None
    if score is None:
        label = "Not started"
    elif score >= 85:
        label = "Excellent"
    elif score >= 70:
        label = "On track"
    elif score >= 50:
        label = "Needs attention"
    else:
        label = "Falling behind"
    return {
        "score": score,
        "label": label,
        "earned_points": round(earned, 1),
        "max_points": max_points,
        "components": components,
        "methodology": (
            "Field activity score (0–100) is a practice-tracking indicator, not a yield prediction: due tasks completed "
            "(50 points) + regular field observations in the last 4 weeks (30 points) + recent pest/disease scouting "
            "notes (20 points). Parts that do not apply yet are left out and the remaining weights are scaled to 100."
        ),
    }


# ---------------------------------------------------------------------------------------------
# Tracking overview
# ---------------------------------------------------------------------------------------------
def _crop_payload(farmer_crop: FarmerCrop) -> dict:
    crop = farmer_crop.crop
    crop_data = data_loader.crops_by_slug().get(crop.slug) if crop else None
    return {"id": crop.id, "slug": crop.slug, "name": crop.name, "image": crop.image, "category": crop.category} if crop else {}


def tracking_overview(db: Session, user: User, farmer_crop_id: int) -> dict:
    fc = db.query(FarmerCrop).filter(FarmerCrop.id == farmer_crop_id, FarmerCrop.user_id == user.id).first()
    if not fc:
        return {"found": False, "message": "Crop not found in your account."}
    today = today_ist()
    crop = fc.crop
    crop_data = data_loader.crops_by_slug().get(crop.slug) if crop else {}
    das = (today - fc.sowing_date).days if fc.sowing_date else None
    stage = stage_for_das(crop_data, das) if crop_data else None
    records = (
        db.query(CropGrowthRecord)
        .filter(CropGrowthRecord.farmer_crop_id == fc.id)
        .order_by(CropGrowthRecord.recorded_at.asc(), CropGrowthRecord.id.asc())
        .all()
    )
    tasks = (
        db.query(FarmingTask)
        .filter(FarmingTask.farmer_crop_id == fc.id)
        .order_by(FarmingTask.due_date.asc(), FarmingTask.id.asc())
        .all()
    )
    activity = compute_field_activity(fc, crop_data, records, tasks, today)
    serialized_tasks = [serialize_task(t, today, crop.name if crop else None) for t in tasks]
    pending = [t for t in serialized_tasks if t["status"] == "pending"]
    growth_series = [
        {"date": r.recorded_at.isoformat(), "plant_height_cm": r.plant_height_cm, "stage": r.stage}
        for r in records
        if r.plant_height_cm is not None
    ]
    return {
        "found": True,
        "today": today.isoformat(),
        "crop": {
            **_crop_payload(fc),
            "variety": fc.variety,
            "sowing_date": fc.sowing_date.isoformat() if fc.sowing_date else None,
            "area_used": fc.area_used,
            "area_unit": fc.area_unit,
            "area_acres": to_acres(fc.area_used, fc.area_unit),
            "status": fc.status,
            "expected_duration_days": crop_data.get("duration_max_days") if crop_data else None,
            "harvest_window": crop_data.get("harvest_window") if crop_data else None,
            "days_to_harvest": max(0, crop_data["duration_max_days"] - das) if crop_data and das is not None and das >= 0 else None,
        },
        "days_after_sowing": das,
        "stage": stage,
        "stage_progress": stage_progress(crop_data, das) if crop_data else None,
        "growth_stages": [
            {"name": s["name"], "start_day": s["start_day"], "end_day": s["end_day"]} for s in (crop_data.get("stages") or [])
        ],
        "field_activity": activity,
        "records": [serialize_record(r) for r in reversed(records)],
        "growth_series": growth_series,
        "tasks": serialized_tasks,
        "next_tasks": pending[:5],
        "counts": {
            "records": len(records),
            "tasks_total": len(serialized_tasks),
            "tasks_pending": len(pending),
            "tasks_done": sum(1 for t in serialized_tasks if t["status"] == "completed"),
            "overdue": sum(1 for t in pending if t["urgency"] == "overdue"),
        },
    }


# ---------------------------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------------------------
def dashboard(db: Session, user: User) -> dict:
    from backend.services import (
        market_service,
        notification_service,
        threat_service,
        weather_context,
        weather_service,
    )

    today = today_ist()
    farm = db.query(Farm).filter(Farm.user_id == user.id).first()
    out: dict = {
        "date": today.isoformat(),
        "user": {
            "full_name": user.full_name,
            "state": user.state,
            "district": user.district,
            "village": user.village,
        },
        "farm": None,
        "setup_required": False,
        "setup_steps": [],
        "weather": None,
        "crops": [],
        "market_snapshot": [],
        "tasks": [],
        "notifications": {},
        "summary": {
            "active_crops": 0,
            "total_area_acres": 0.0,
            "tasks_pending": 0,
            "tasks_overdue": 0,
            "active_crop_risks": 0,
            "unread_notifications": 0,
        },
    }
    if farm is None:
        out["setup_required"] = True
        out["setup_steps"] = [
            {"title": "Create your farm profile", "description": "Add your land, soil, water source and location so recommendations use your conditions.", "link": "/farm-profile"},
            {"title": "Pick a crop with Smart Crop Selection", "description": "Get a transparent suitability score built from your soil, water, season and location.", "link": "/crop-selection"},
            {"title": "Follow your cultivation guide and task calendar", "description": "See stage-wise practices and auto-generated tasks from sowing to harvest.", "link": "/cultivation-guide"},
        ]
        return out

    out["farm"] = {
        "name": farm.name,
        "village": farm.village,
        "district": farm.district,
        "state": farm.state,
        "total_area": farm.total_area,
        "area_unit": farm.area_unit,
        "area_acres": to_acres(farm.total_area, farm.area_unit),
        "soil_type": farm.soil_type,
        "farming_season": farm.farming_season,
        "latitude": farm.latitude,
        "longitude": farm.longitude,
    }

    crops = (
        db.query(FarmerCrop)
        .filter(FarmerCrop.user_id == user.id, FarmerCrop.status == "active")
        .order_by(FarmerCrop.id.asc())
        .all()
    )
    crops_by_slug = data_loader.crops_by_slug()

    # ---- weather (cached; demo fallback clearly flagged) ----
    forecast = None
    try:
        forecast = weather_context.get_cached_forecast(db, farm, fallback_state=user.state, persist=False)
    except Exception:
        forecast = None
    weather_summary: dict = {}
    advisories: list[dict] = []
    if forecast:
        weather_summary = weather_service.summarise(forecast)
        cur = forecast.get("current") or {}
        day0 = (forecast.get("daily") or [{}])[0]
        out["weather"] = {
            "temp": cur.get("temp"),
            "feels_like": cur.get("feels_like"),
            "condition": cur.get("condition") or day0.get("condition"),
            "icon": cur.get("icon") or day0.get("icon"),
            "humidity": cur.get("humidity"),
            "wind": cur.get("wind"),
            "tmin": day0.get("tmin"),
            "tmax": day0.get("tmax"),
            "rain_mm_today": day0.get("rain_mm"),
            "rain_prob_today": day0.get("rain_prob"),
            "rain_7d": weather_summary.get("rain_7d"),
            "is_demo": forecast.get("is_demo"),
            "source": forecast.get("source"),
            "location": forecast.get("location"),
            "fetched_at": forecast.get("fetched_at"),
        }

    # ---- crops ----
    market_seen: set[str] = set()
    for fc in crops:
        crop = fc.crop
        if crop is None:
            continue
        crop_data = crops_by_slug.get(crop.slug) or {}
        das = (today - fc.sowing_date).days if fc.sowing_date else None
        stage = stage_for_das(crop_data, das) if crop_data else None
        progress = stage_progress(crop_data, das) if crop_data else None
        records = db.query(CropGrowthRecord).filter(CropGrowthRecord.farmer_crop_id == fc.id).all()
        tasks = db.query(FarmingTask).filter(FarmingTask.farmer_crop_id == fc.id).order_by(FarmingTask.due_date.asc()).all()
        activity = compute_field_activity(fc, crop_data, records, tasks, today)
        pending = [t for t in tasks if t.status == "pending"]
        pending.sort(key=lambda t: (t.due_date, t.id))
        next_task = serialize_task(pending[0], today, crop.name) if pending else None
        overdue = sum(1 for t in pending if t.due_date < today)
        due_today = sum(1 for t in pending if t.due_date == today)

        threats = threat_service.threats_for_crop(crop.slug, das, weather_summary) if das is not None else []
        top_threat = threats[0] if threats else None

        snapshot = None
        commodity = crop_data.get("commodity") or crop.commodity
        variety = crop_data.get("default_variety") or crop.default_variety
        if commodity and commodity not in market_seen:
            try:
                snap = market_service.price_snapshot_for_commodity(db, commodity, variety)
            except Exception:
                snap = None
            if snap:
                market_seen.add(commodity)
                compact = {
                    "commodity": snap["commodity"],
                    "variety": snap["variety"],
                    "price_date": snap["price_date"],
                    "basis": snap["basis"],
                    "is_demo": snap["is_demo"],
                    "avg_modal_price": snap["avg_modal_price"],
                    "avg_change_pct": snap["avg_change_pct"],
                    "trend": snap["trend"],
                    "best_market": snap["best_market"],
                    "markets_count": snap["markets_count"],
                }
                out["market_snapshot"].append(compact)
                if commodity == (crop_data.get("commodity") or crop.commodity):
                    snapshot = compact

        out["crops"].append(
            {
                "farmer_crop_id": fc.id,
                "crop_id": crop.id,
                "slug": crop.slug,
                "name": crop.name,
                "image": crop.image,
                "variety": fc.variety,
                "sowing_date": fc.sowing_date.isoformat() if fc.sowing_date else None,
                "area_used": fc.area_used,
                "area_unit": fc.area_unit,
                "area_acres": to_acres(fc.area_used, fc.area_unit),
                "status": fc.status,
                "days_after_sowing": das,
                "stage": stage["name"] if stage else None,
                "stage_window": {"start_day": stage["start_day"], "end_day": stage["end_day"]} if stage else None,
                "stage_progress": progress,
                "field_activity": {"score": activity["score"], "label": activity["label"]},
                "next_task": next_task,
                "tasks": {"pending": len(pending), "overdue": overdue, "due_today": due_today},
                "records_count": len(records),
                "last_record_date": max((r.recorded_at for r in records), default=None).isoformat() if records else None,
                "top_threat": (
                    {
                        "code": top_threat["code"],
                        "name": top_threat["name"],
                        "risk_level": top_threat["risk_level"],
                        "risk_score": top_threat["risk_score"],
                        "status": top_threat["status"],
                    }
                    if top_threat
                    else None
                ),
                "active_risks": sum(1 for t in threats if t["risk_level"] in ("High", "Medium")),
                "market_snapshot": snapshot,
            }
        )

    # ---- upcoming tasks across crops ----
    name_map = {fc.id: (fc.crop.name if fc.crop else "Crop") for fc in crops}
    upcoming = []
    for fc in crops:
        for t in db.query(FarmingTask).filter(FarmingTask.farmer_crop_id == fc.id, FarmingTask.status == "pending").all():
            upcoming.append(serialize_task(t, today, name_map.get(fc.id)))
    upcoming.sort(key=lambda t: (t["due_date"], t["id"]))
    out["tasks"] = upcoming[:6]

    # ---- notifications (sync once to keep the dashboard inbox fresh) ----
    try:
        notification_service.sync_notifications(db, user, farm)
    except Exception:
        db.rollback()
    inbox = notification_service.list_notifications(db, user, unread_only=False, limit=4, offset=0)
    out["notifications"] = {
        "unread_count": inbox["unread_count"],
        "latest": inbox["items"][:4],
    }

    out["crops"].sort(key=lambda c: (-c["tasks"]["overdue"], -(c["field_activity"]["score"] or 0), c["farmer_crop_id"]))
    out["summary"] = {
        "active_crops": len(out["crops"]),
        "total_area_acres": round(sum(c["area_acres"] or 0 for c in out["crops"]), 2),
        "tasks_pending": sum(c["tasks"]["pending"] for c in out["crops"]),
        "tasks_overdue": sum(c["tasks"]["overdue"] for c in out["crops"]),
        "active_crop_risks": sum(c["active_risks"] for c in out["crops"]),
        "unread_notifications": inbox["unread_count"],
    }
    return out
