"""In-app notifications and channel preferences."""
from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel

from backend.core.deps import CurrentUser, DbSession
from backend.routes.common import get_farm
from backend.services import notification_service

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


class NotificationReadIn(BaseModel):
    is_read: bool = True


class PrefsIn(BaseModel):
    task_reminders: bool | None = None
    weather_alerts: bool | None = None
    threat_alerts: bool | None = None
    price_alerts: bool | None = None
    market_updates: bool | None = None
    channels: dict[str, bool] | None = None


@router.get("")
def list_inbox(
    user: CurrentUser,
    db: DbSession,
    sync: bool = Query(True, description="Refresh due-task, weather, threat and price-alert notifications before listing."),
    unread_only: bool = Query(False),
    type: str | None = Query(None, pattern="^(task|weather|threat|price|market|general)$"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    sync_result = None
    if sync:
        sync_result = notification_service.sync_notifications(db, user, get_farm(db, user))
    data = notification_service.list_notifications(db, user, unread_only=unread_only, ntype=type, limit=limit, offset=offset)
    data["sync"] = sync_result
    data["channel_note"] = notification_service.CHANNEL_NOTE
    return data


@router.post("/sync")
def sync_now(user: CurrentUser, db: DbSession, type: str | None = Query(None, pattern="^(task|weather|threat|price|market|general)$")):
    farm = get_farm(db, user)
    if type:
        try:
            created = notification_service.sync_type(db, user, type, farm)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
        result = {"created": created, "by_type": {type: created}}
    else:
        result = notification_service.sync_notifications(db, user, farm)
    inbox = notification_service.list_notifications(db, user, limit=1)
    result["unread_count"] = inbox["unread_count"]
    result["message"] = (
        f"{result['created']} new notification(s) added." if result["created"] else "You're up to date — no new notifications."
    )
    return result


@router.patch("/{notification_id}")
def toggle_read(notification_id: int, payload: NotificationReadIn, user: CurrentUser, db: DbSession):
    row = notification_service.mark_read(db, user, notification_id, payload.is_read)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    return {"notification": notification_service.serialize_notification(row), "message": "Notification updated."}


@router.post("/read-all")
def read_all(user: CurrentUser, db: DbSession):
    updated = notification_service.mark_all_read(db, user)
    return {"updated": updated, "message": f"{updated} notification(s) marked as read."}


@router.delete("/{notification_id}")
def remove_notification(notification_id: int, user: CurrentUser, db: DbSession):
    if not notification_service.delete_notification(db, user, notification_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    return {"message": "Notification deleted."}


@router.post("/clear-read")
def clear_read(user: CurrentUser, db: DbSession):
    deleted = notification_service.clear_read(db, user)
    return {"deleted": deleted, "message": f"{deleted} read notification(s) cleared."}


@router.get("/prefs")
def read_prefs(user: CurrentUser):
    return {"prefs": notification_service.get_prefs(user), "channel_note": notification_service.CHANNEL_NOTE}


@router.put("/prefs")
def write_prefs(payload: PrefsIn, user: CurrentUser, db: DbSession):
    prefs = notification_service.update_prefs(db, user, payload.model_dump(exclude_none=True))
    return {"prefs": prefs, "channel_note": notification_service.CHANNEL_NOTE, "message": "Notification preferences saved."}
