"""Crop health & progress tracking: dashboard, growth records, task calendar."""
from fastapi import APIRouter, HTTPException, Query, status

from backend.core.deps import CurrentUser, DbSession
from backend.models import FarmerCrop, FarmingTask, User
from backend.schemas.tracking import GrowthRecordIn, GrowthRecordUpdateIn, TaskIn, TaskToggleIn
from backend.services import calendar_service, tracking_service

router = APIRouter(prefix="/api/tracking", tags=["tracking"])


def _owned_crop(db, user: User, farmer_crop_id: int) -> FarmerCrop:
    fc = db.query(FarmerCrop).filter(FarmerCrop.id == farmer_crop_id, FarmerCrop.user_id == user.id).first()
    if not fc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Crop not found in your account.")
    return fc


def _raise_value(exc: ValueError, status_code: int = status.HTTP_400_BAD_REQUEST):
    raise HTTPException(status_code=status_code, detail=str(exc))


@router.get("/dashboard")
def dashboard(user: CurrentUser, db: DbSession):
    return tracking_service.dashboard(db, user)


@router.get("/crops/{farmer_crop_id}")
def crop_tracking(farmer_crop_id: int, user: CurrentUser, db: DbSession):
    data = tracking_service.tracking_overview(db, user, farmer_crop_id)
    if not data.get("found"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Crop not found in your account.")
    return data


@router.post("/crops/{farmer_crop_id}/records", status_code=status.HTTP_201_CREATED)
def create_record(farmer_crop_id: int, payload: GrowthRecordIn, user: CurrentUser, db: DbSession):
    fc = _owned_crop(db, user, farmer_crop_id)
    try:
        row = tracking_service.add_growth_record(db, user, fc, payload.model_dump(exclude_unset=True))
    except ValueError as exc:
        _raise_value(exc)
    return {"record": tracking_service.serialize_record(row), "message": "Field observation saved."}


@router.patch("/records/{record_id}")
def edit_record(record_id: int, payload: GrowthRecordUpdateIn, user: CurrentUser, db: DbSession):
    try:
        row = tracking_service.update_growth_record(db, user, record_id, payload.model_dump(exclude_unset=True))
    except ValueError as exc:
        _raise_value(exc, status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST)
    return {"record": tracking_service.serialize_record(row), "message": "Field observation updated."}


@router.delete("/records/{record_id}")
def remove_record(record_id: int, user: CurrentUser, db: DbSession):
    if not tracking_service.delete_growth_record(db, user, record_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Growth record not found.")
    return {"message": "Field observation deleted."}


@router.get("/tasks")
def tasks(
    user: CurrentUser,
    db: DbSession,
    status_filter: str | None = Query(None, alias="status", pattern="^(pending|completed)$"),
    farmer_crop_id: int | None = Query(None, gt=0),
    include_past_days: int | None = Query(None, ge=0, le=400),
):
    return tracking_service.list_tasks(
        db, user, status=status_filter, farmer_crop_id=farmer_crop_id, include_past_days=include_past_days
    )


@router.post("/tasks", status_code=status.HTTP_201_CREATED)
def create_task(payload: TaskIn, user: CurrentUser, db: DbSession):
    fc = _owned_crop(db, user, payload.farmer_crop_id)
    data = payload.model_dump(exclude_unset=True)
    data["title"] = payload.title
    data["category"] = payload.category
    try:
        task = tracking_service.add_manual_task(db, user, fc, data)
    except ValueError as exc:
        _raise_value(exc)
    from backend.utils.time import today_ist

    return {
        "task": tracking_service.serialize_task(task, today_ist(), fc.crop.name if fc.crop else None),
        "message": "Task added to your calendar.",
    }


@router.post("/tasks/{task_id}/toggle")
def toggle_task(task_id: int, payload: TaskToggleIn, user: CurrentUser, db: DbSession):
    try:
        task = tracking_service.toggle_task(db, user, task_id, payload.completed)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    crop = db.get(FarmerCrop, task.farmer_crop_id)
    from backend.utils.time import today_ist

    return {
        "task": tracking_service.serialize_task(task, today_ist(), crop.crop.name if crop and crop.crop else None),
        "message": "Task marked as completed." if task.status == "completed" else "Task reopened.",
    }


@router.delete("/tasks/{task_id}")
def delete_task(task_id: int, user: CurrentUser, db: DbSession):
    if not tracking_service.delete_task(db, user, task_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    return {"message": "Task deleted."}


@router.post("/crops/{farmer_crop_id}/sync-calendar")
def resync_calendar(farmer_crop_id: int, user: CurrentUser, db: DbSession):
    fc = _owned_crop(db, user, farmer_crop_id)
    tasks_list = calendar_service.sync_crop_tasks(db, fc, commit=True)
    pending = sum(1 for t in tasks_list if t.status == "pending")
    return {
        "message": f"Calendar refreshed from the latest crop guide: {len(tasks_list)} tasks ({pending} pending) remain. Completed and manual tasks were kept.",
        "tasks": len(tasks_list),
        "pending": pending,
    }
