"""Crop Threat Intelligence: threat library, risk assessment for the farmer's crops and leaf photo upload."""
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status

from backend.core.deps import CurrentUser, DbSession
from backend.routes.common import get_farm
from backend.services import image_diagnosis, threat_service

router = APIRouter(prefix="/api/threats", tags=["threats"])


@router.get("/library")
def threat_library(crop: str | None = Query(None, max_length=40)):
    items = threat_service.get_library(crop or None)
    return {
        "threats": items,
        "count": len(items),
        "safety_note": threat_service.THREAT_SAFETY_NOTE,
        "crop_filter": crop or None,
    }


@router.get("/my")
def my_threats(
    user: CurrentUser,
    db: DbSession,
    farmer_crop_id: int | None = Query(None, gt=0),
    refresh: bool = Query(True),
):
    farm = get_farm(db, user)
    data = threat_service.get_crop_threats(db, user, farm, farmer_crop_id=farmer_crop_id, refresh=refresh)
    if farmer_crop_id is not None and not data["crops"]:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Crop not found in your account.")
    return data


@router.get("/model-status")
def leaf_model_status(user: CurrentUser):
    status_info = image_diagnosis.model_status()
    return {
        "model": status_info,
        "label": image_diagnosis.MODEL_LABEL,
        "disclaimer": image_diagnosis.DISCLAIMER,
        "accepted_types": sorted(image_diagnosis.ALLOWED_TYPES),
        "max_bytes": image_diagnosis.MAX_BYTES,
        "unavailable_message": image_diagnosis.UNAVAILABLE_ADVISORY,
    }


@router.post("/images", status_code=status.HTTP_201_CREATED)
async def upload_leaf_photo(
    user: CurrentUser,
    db: DbSession,
    file: UploadFile = File(...),
    farmer_crop_id: int | None = Form(None),
):
    data = await file.read(image_diagnosis.MAX_BYTES + 1)
    content_type = (file.content_type or "").lower().split(";")[0].strip()
    if farmer_crop_id is not None and farmer_crop_id <= 0:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Choose a valid crop.")
    try:
        result = image_diagnosis.analyze_image_bytes(
            db, user, data, content_type, file.filename or "leaf-photo", farmer_crop_id=farmer_crop_id
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    finally:
        await file.close()
    return result


@router.get("/images")
def leaf_photos(user: CurrentUser, db: DbSession, farmer_crop_id: int | None = Query(None, gt=0)):
    return {
        "images": image_diagnosis.list_images(db, user, farmer_crop_id=farmer_crop_id),
        "model_status": image_diagnosis.model_status(),
        "disclaimer": image_diagnosis.DISCLAIMER,
    }


@router.delete("/images/{image_id}")
def delete_leaf_photo(image_id: int, user: CurrentUser, db: DbSession):
    ok = image_diagnosis.delete_image(db, user, image_id)
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Photo not found.")
    return {"message": "Photo deleted."}
