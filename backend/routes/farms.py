"""Farm profile: the single farm attached to the logged-in user."""
from fastapi import APIRouter, HTTPException, status

from backend.core.deps import CurrentUser, DbSession
from backend.models import Farm, FarmLocation
from backend.routes.common import get_farm
from backend.schemas.farm import FarmIn, FarmLocationIn
from backend.services import crop_engine, weather_service

router = APIRouter(prefix="/api/farm", tags=["farm"])


def _serialize_farm(farm: Farm | None) -> dict | None:
    if farm is None:
        return None
    return {
        "id": farm.id,
        "name": farm.name,
        "state": farm.state,
        "district": farm.district,
        "village": farm.village,
        "latitude": farm.latitude,
        "longitude": farm.longitude,
        "location_source": farm.location_source,
        "total_area": farm.total_area,
        "area_unit": farm.area_unit,
        "area_acres": crop_engine.to_acres(farm.total_area, farm.area_unit),
        "soil_type": farm.soil_type,
        "soil_ph": farm.soil_ph,
        "water_availability": farm.water_availability,
        "irrigation_method": farm.irrigation_method,
        "farming_season": farm.farming_season,
        "previous_crops": farm.previous_crops,
        "created_at": farm.created_at.isoformat() if farm.created_at else None,
        "updated_at": farm.updated_at.isoformat() if farm.updated_at else None,
    }


def _serialize_location(loc: FarmLocation) -> dict:
    return {
        "id": loc.id,
        "label": loc.label,
        "state": loc.state,
        "district": loc.district,
        "village": loc.village,
        "latitude": loc.latitude,
        "longitude": loc.longitude,
        "source": loc.source,
        "is_primary": loc.is_primary,
        "created_at": loc.created_at.isoformat() if loc.created_at else None,
    }


@router.get("")
def read_farm(user: CurrentUser, db: DbSession):
    farm = get_farm(db, user)
    locations = db.query(FarmLocation).filter(FarmLocation.farm_id == farm.id).order_by(FarmLocation.created_at.desc()).all() if farm else []
    resolved = weather_service.resolve_location(farm, user.state)
    return {
        "farm": _serialize_farm(farm),
        "locations": [_serialize_location(l) for l in locations],
        "resolved_location": resolved,
        "soil_note": "Soil type and pH are self-reported. GPS or map location is not a soil test — confirm with a soil test from your KVK or agriculture department.",
    }


@router.put("")
def upsert_farm(payload: FarmIn, user: CurrentUser, db: DbSession):
    farm = get_farm(db, user)
    data = payload.model_dump()
    if farm is None:
        farm = Farm(user_id=user.id, **data)
        db.add(farm)
        db.flush()
        db.add(
            FarmLocation(
                farm_id=farm.id, label=farm.name, state=farm.state, district=farm.district, village=farm.village,
                latitude=farm.latitude, longitude=farm.longitude, source=farm.location_source or "village", is_primary=True,
            )
        )
    else:
        for k, v in data.items():
            setattr(farm, k, v)
        primary = db.query(FarmLocation).filter(FarmLocation.farm_id == farm.id, FarmLocation.is_primary.is_(True)).first()
        if primary is None:
            db.add(
                FarmLocation(
                    farm_id=farm.id, label=farm.name, state=farm.state, district=farm.district, village=farm.village,
                    latitude=farm.latitude, longitude=farm.longitude, source=farm.location_source or "village", is_primary=True,
                )
            )
        else:
            primary.label = farm.name
            primary.state, primary.district, primary.village = farm.state, farm.district, farm.village
            primary.latitude, primary.longitude = farm.latitude, farm.longitude
            primary.source = farm.location_source or "village"
    # Keep the user's own location fields in step with the farm so fallbacks are consistent.
    user.state, user.district, user.village = farm.state, farm.district, farm.village
    db.commit()
    db.refresh(farm)
    return {"farm": _serialize_farm(farm), "message": "Farm profile saved."}


@router.patch("/location")
def set_location(payload: FarmLocationIn, user: CurrentUser, db: DbSession):
    farm = get_farm(db, user)
    if farm is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Save your farm profile before adding coordinates.")
    farm.latitude = payload.latitude
    farm.longitude = payload.longitude
    farm.location_source = payload.source
    db.query(FarmLocation).filter(FarmLocation.farm_id == farm.id).update({FarmLocation.is_primary: False})
    db.add(
        FarmLocation(
            farm_id=farm.id,
            label=payload.label or farm.name,
            state=farm.state, district=farm.district, village=farm.village,
            latitude=payload.latitude, longitude=payload.longitude, source=payload.source, is_primary=True,
        )
    )
    db.commit()
    db.refresh(farm)
    locations = db.query(FarmLocation).filter(FarmLocation.farm_id == farm.id).order_by(FarmLocation.created_at.desc()).all()
    return {
        "farm": _serialize_farm(farm),
        "locations": [_serialize_location(l) for l in locations],
        "resolved_location": weather_service.resolve_location(farm, user.state),
        "message": "Farm coordinates saved on this device's map position." if payload.source == "gps" else "Farm coordinates saved.",
    }


@router.delete("/location")
def clear_location(user: CurrentUser, db: DbSession):
    farm = get_farm(db, user)
    if farm is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Farm profile not found.")
    farm.latitude = None
    farm.longitude = None
    farm.location_source = None
    db.query(FarmLocation).filter(FarmLocation.farm_id == farm.id).update({FarmLocation.is_primary: False})
    db.add(
        FarmLocation(
            farm_id=farm.id, label=farm.name, state=farm.state, district=farm.district, village=farm.village,
            latitude=None, longitude=None, source="village", is_primary=True,
        )
    )
    db.commit()
    db.refresh(farm)
    return {"farm": _serialize_farm(farm), "message": "Coordinates cleared. The village and district are now used for weather."}
