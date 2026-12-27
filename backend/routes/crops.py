"""Crop catalogue, suitability recommendation, saved recommendations and the farmer's own crops."""
from fastapi import APIRouter, HTTPException, status
from sqlalchemy.orm import Session

from backend.core.deps import CurrentUser, DbSession
from backend.models import CropCatalog, CropRecommendation, FarmerCrop, FarmingTask, User
from backend.routes.common import get_farm
from backend.schemas.crop import CompareIn, FarmerCropIn, FarmerCropUpdateIn, RecommendIn
from backend.services import calendar_service, chat_corpus, crop_engine, crop_stages, data_loader
from backend.services import tracking_service
from backend.utils.time import today_ist

router = APIRouter(prefix="/api/crops", tags=["crops"])


def _catalog_public(crop: dict, full: bool = False) -> dict:
    base = {
        "slug": crop["slug"],
        "name": crop["name"],
        "local_names": crop.get("local_names", []),
        "category": crop.get("category"),
        "commodity": crop.get("commodity"),
        "default_variety": crop.get("default_variety"),
        "image": crop.get("image", ""),
        "description": crop.get("description", ""),
        "soil_types": crop.get("soil_types", []),
        "ph_min": crop.get("ph_min"),
        "ph_max": crop.get("ph_max"),
        "temp_min_c": crop.get("temp_min_c"),
        "temp_max_c": crop.get("temp_max_c"),
        "rainfall_min_mm": crop.get("rainfall_min_mm"),
        "rainfall_max_mm": crop.get("rainfall_max_mm"),
        "water_requirement": crop.get("water_requirement"),
        "irrigation_critical": crop.get("irrigation_critical", []),
        "duration_min_days": crop.get("duration_min_days"),
        "duration_max_days": crop.get("duration_max_days"),
        "seasons": crop.get("seasons", []),
        "sowing_window": crop.get("sowing_window", ""),
        "harvest_window": crop.get("harvest_window", ""),
        "input_cost_min": crop.get("input_cost_min"),
        "input_cost_max": crop.get("input_cost_max"),
        "yield_min": crop.get("yield_min"),
        "yield_max": crop.get("yield_max"),
        "yield_note": crop.get("yield_note", ""),
        "risks": crop.get("risks", []),
        "states": crop.get("states", []),
        "npk_note": crop.get("npk_note", ""),
        "seed_rate": crop.get("seed_rate", ""),
        "spacing": crop.get("spacing", ""),
        "varieties": crop.get("varieties", []),
        "stages": crop.get("stages", []),
    }
    if full:
        base["guide"] = crop.get("guide", {})
        base["guide_sections"] = chat_corpus.GUIDE_SECTIONS
    return base


def _owned_crop(db: Session, user: User, farmer_crop_id: int) -> FarmerCrop:
    fc = (
        db.query(FarmerCrop)
        .filter(FarmerCrop.id == farmer_crop_id, FarmerCrop.user_id == user.id)
        .first()
    )
    if fc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Crop not found in your account.")
    return fc


def serialize_farmer_crop(db: Session, fc: FarmerCrop) -> dict:
    today = today_ist()
    crop = fc.crop
    cd = data_loader.crops_by_slug().get(crop.slug) if crop else {}
    das = (today - fc.sowing_date).days if fc.sowing_date else None
    stage = crop_stages.stage_for_das(cd, das) if cd else None
    progress = crop_stages.stage_progress(cd, das) if cd else None
    tasks = db.query(FarmingTask).filter(FarmingTask.farmer_crop_id == fc.id).all()
    pending = [t for t in tasks if t.status == "pending"]
    overdue = sum(1 for t in pending if t.due_date < today)
    return {
        "id": fc.id,
        "crop_id": crop.id if crop else None,
        "slug": crop.slug if crop else None,
        "name": crop.name if crop else "Crop",
        "local_names": cd.get("local_names", []),
        "image": crop.image if crop else "",
        "category": cd.get("category"),
        "commodity": cd.get("commodity") or (crop.commodity if crop else None),
        "default_variety": cd.get("default_variety") or (crop.default_variety if crop else None),
        "variety": fc.variety,
        "sowing_date": fc.sowing_date.isoformat() if fc.sowing_date else None,
        "area_used": fc.area_used,
        "area_unit": fc.area_unit,
        "area_acres": crop_engine.to_acres(fc.area_used, fc.area_unit),
        "status": fc.status,
        "days_after_sowing": das,
        "stage": stage["name"] if stage else None,
        "stage_window": {"start_day": stage["start_day"], "end_day": stage["end_day"]} if stage else None,
        "stage_progress": progress,
        "expected_duration_days": cd.get("duration_max_days"),
        "harvest_window": cd.get("harvest_window"),
        "days_to_harvest": max(0, cd["duration_max_days"] - das) if cd and das is not None and das >= 0 else None,
        "tasks": {
            "total": len(tasks),
            "pending": len(pending),
            "overdue": overdue,
            "completed": sum(1 for t in tasks if t.status == "completed"),
        },
        "created_at": fc.created_at.isoformat() if fc.created_at else None,
        "updated_at": fc.updated_at.isoformat() if fc.updated_at else None,
    }


def _validate_variety(crop_slug: str, variety: str | None) -> str:
    """Use the chosen variety when supplied, otherwise the crop's default variety."""
    cd = data_loader.crops_by_slug().get(crop_slug) or {}
    if variety:
        return variety.strip()[:120]
    return (cd.get("default_variety") or "Common")[:120]


# ---------------------------------------------------------------------------------------------
# Catalogue
# ---------------------------------------------------------------------------------------------
@router.get("/catalog")
def catalog():
    return {
        "crops": [_catalog_public(c) for c in data_loader.crops()],
        "guide_sections": chat_corpus.GUIDE_SECTIONS,
        "disclaimer": (
            "Crop requirement ranges and practices are general guidance compiled for Smart Farmer. "
            "They are not a guarantee of yield or price. Confirm variety choice and input use with your KVK or agriculture officer."
        ),
    }


@router.get("/catalog/{slug}")
def catalog_detail(slug: str):
    crop = data_loader.crops_by_slug().get(slug)
    if not crop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Crop not found in the catalogue.")
    return {"crop": _catalog_public(crop, full=True)}


# ---------------------------------------------------------------------------------------------
# Recommendations
# ---------------------------------------------------------------------------------------------
@router.post("/recommend")
def recommend(payload: RecommendIn, user: CurrentUser, db: DbSession):
    inputs = payload.engine_inputs()
    rec = crop_engine.recommend(inputs, top_n=payload.top_n, ref_date=today_ist())
    rec["generated_at"] = today_ist().isoformat()
    farm = get_farm(db, user)
    row = CropRecommendation(
        user_id=user.id,
        farm_id=farm.id if farm else None,
        input_data=inputs,
        results=rec,
        top_crop_slug=rec.get("top_pick"),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    rec["recommendation_id"] = row.id
    return rec


@router.get("/recommendations")
def recommendation_history(user: CurrentUser, db: DbSession):
    rows = (
        db.query(CropRecommendation)
        .filter(CropRecommendation.user_id == user.id)
        .order_by(CropRecommendation.created_at.desc(), CropRecommendation.id.desc())
        .limit(10)
        .all()
    )
    by_slug = data_loader.crops_by_slug()
    return {
        "items": [
            {
                "id": r.id,
                "top_crop_slug": r.top_crop_slug,
                "top_crop_name": (by_slug.get(r.top_crop_slug or "") or {}).get("name"),
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "inputs": {
                    "season": (r.input_data or {}).get("season"),
                    "soil_type": (r.input_data or {}).get("soil_type"),
                    "water_availability": (r.input_data or {}).get("water_availability"),
                    "state": (r.input_data or {}).get("state"),
                },
                "top_pick": ((r.results or {}).get("top") or [None])[0],
            }
            for r in rows
        ]
    }


@router.post("/compare")
def compare(payload: CompareIn):
    inputs = payload.engine_inputs()
    items = crop_engine.compare(payload.crop_slugs, inputs, ref_date=today_ist())
    return {
        "items": items,
        "inputs": inputs,
        "methodology": (
            "Each crop is scored with the same transparent rule engine used in Smart Crop Selection: soil type (20), "
            "soil pH (10), temperature (18), rainfall (14), water availability & irrigation (14), season (10), "
            "location (6) and crop preference (8). Scores are planning estimates, not guarantees."
        ),
        "disclaimer": crop_engine.recommend(inputs, top_n=1)["disclaimer"],
    }


# ---------------------------------------------------------------------------------------------
# Farmer crops
# ---------------------------------------------------------------------------------------------
@router.get("/my")
def my_crops(user: CurrentUser, db: DbSession):
    rows = (
        db.query(FarmerCrop)
        .filter(FarmerCrop.user_id == user.id)
        .order_by(FarmerCrop.status.asc(), FarmerCrop.id.desc())
        .all()
    )
    return {"crops": [serialize_farmer_crop(db, fc) for fc in rows]}


@router.post("/my", status_code=status.HTTP_201_CREATED)
def add_my_crop(payload: FarmerCropIn, user: CurrentUser, db: DbSession):
    farm = get_farm(db, user)
    crop = db.query(CropCatalog).filter(CropCatalog.slug == payload.crop_slug).first()
    if crop is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Crop not found in the catalogue.")
    fc = FarmerCrop(
        user_id=user.id,
        farm_id=farm.id if farm else None,
        crop_id=crop.id,
        variety=_validate_variety(payload.crop_slug, payload.variety),
        sowing_date=payload.sowing_date,
        area_used=payload.area_used,
        area_unit=payload.area_unit,
        status="active",
    )
    db.add(fc)
    db.flush()
    tasks = calendar_service.sync_crop_tasks(db, fc, commit=False)
    db.commit()
    db.refresh(fc)
    return {
        "crop": serialize_farmer_crop(db, fc),
        "tasks_created": len(tasks),
        "message": f"{crop.name} added. {len(tasks)} calendar tasks were prepared from sowing to harvest.",
    }


@router.get("/my/{farmer_crop_id}")
def my_crop_detail(farmer_crop_id: int, user: CurrentUser, db: DbSession):
    fc = _owned_crop(db, user, farmer_crop_id)
    return {"crop": serialize_farmer_crop(db, fc)}


@router.patch("/my/{farmer_crop_id}")
def update_my_crop(farmer_crop_id: int, payload: FarmerCropUpdateIn, user: CurrentUser, db: DbSession):
    fc = _owned_crop(db, user, farmer_crop_id)
    data = payload.model_dump(exclude_unset=True)
    for key in ("variety", "sowing_date", "area_used", "area_unit", "status"):
        if key in data:
            setattr(fc, key, data[key])
    db.flush()
    resynced = False
    if "sowing_date" in data:
        calendar_service.sync_crop_tasks(db, fc, commit=False)
        resynced = True
    db.commit()
    db.refresh(fc)
    return {
        "crop": serialize_farmer_crop(db, fc),
        "tasks_resynced": resynced,
        "message": "Crop updated." + (" Pending calendar tasks were re-dated to the new sowing date." if resynced else ""),
    }


@router.delete("/my/{farmer_crop_id}")
def delete_my_crop(farmer_crop_id: int, user: CurrentUser, db: DbSession):
    fc = _owned_crop(db, user, farmer_crop_id)
    name = fc.crop.name if fc.crop else "Crop"
    db.delete(fc)
    db.commit()
    return {"message": f"{name} and its tasks, growth records and risk entries were removed."}


@router.get("/my/{farmer_crop_id}/guide")
def my_crop_guide(farmer_crop_id: int, user: CurrentUser, db: DbSession):
    fc = _owned_crop(db, user, farmer_crop_id)
    slug = fc.crop.slug if fc.crop else ""
    crop = data_loader.crops_by_slug().get(slug)
    if not crop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Crop guide not found.")
    tasks = db.query(FarmingTask).filter(FarmingTask.farmer_crop_id == fc.id).all()
    tasks_sorted = sorted(tasks, key=lambda t: (t.due_date, t.id))
    today = today_ist()
    return {
        "farmer_crop": serialize_farmer_crop(db, fc),
        "crop": _catalog_public(crop, full=True),
        "varieties": crop.get("varieties", []),
        "calendar": [tracking_service.serialize_task(t, today, crop["name"]) for t in tasks_sorted],
    }
