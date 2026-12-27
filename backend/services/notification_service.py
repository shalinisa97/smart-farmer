"""In-app notifications: task reminders, weather advisories, threat alerts, price alerts and market updates.

Only in-app notifications are delivered. SMS / WhatsApp / e-mail channels can be switched on in
preferences as a record of intent, but no SMS/WhatsApp gateway is configured in this build, so nothing
is sent outside the app (this is stated clearly on the Notifications page).
"""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.models import FarmerCrop, FarmingTask, Notification, User
from backend.models.user import default_prefs
from backend.services import data_loader
from backend.utils.time import today_ist, utcnow

PREF_KEY_BY_TYPE = {
    "task": "task_reminders",
    "weather": "weather_alerts",
    "threat": "threat_alerts",
    "price": "price_alerts",
    "market": "market_updates",
    "general": None,
}
VALID_TYPES = ("task", "weather", "threat", "price", "market", "general")
CHANNEL_NOTE = (
    "In-app notifications are active. SMS, WhatsApp and e-mail are recorded as preferences only in this build — "
    "no SMS/WhatsApp gateway is configured, so nothing is sent to your phone."
)


def get_prefs(user: User) -> dict:
    base = default_prefs()
    stored = user.notification_prefs or {}
    merged = {**base, **{k: v for k, v in stored.items() if k != "channels"}}
    channels = {**base["channels"], **(stored.get("channels") or {})}
    merged["channels"] = channels
    return merged


def _pref_allows(prefs: dict, ntype: str) -> bool:
    if not prefs.get("channels", {}).get("in_app", True):
        return False
    key = PREF_KEY_BY_TYPE.get(ntype)
    if key is None:
        return True
    return bool(prefs.get(key, True))


def create_notification(
    db: Session,
    user: User,
    ntype: str,
    title: str,
    message: str,
    severity: str = "info",
    link: str | None = None,
    dedupe_key: str | None = None,
    commit: bool = True,
) -> Notification | None:
    """Insert a notification once per dedupe key, respecting the user's in-app preferences."""
    prefs = get_prefs(user)
    if not _pref_allows(prefs, ntype):
        return None
    key = (dedupe_key or f"{ntype}:{title}")[:160]
    existing = (
        db.query(Notification).filter(Notification.user_id == user.id, Notification.dedupe_key == key).first()
    )
    if existing:
        return None
    row = Notification(
        user_id=user.id,
        type=ntype if ntype in VALID_TYPES else "general",
        title=title[:160],
        message=message,
        severity=severity if severity in ("info", "warning", "critical") else "info",
        link=link,
        dedupe_key=key,
        created_at=utcnow(),
    )
    try:
        db.add(row)
        if commit:
            db.commit()
            db.refresh(row)
        else:
            db.flush()
        return row
    except IntegrityError:
        db.rollback()
        return None


def serialize_notification(n: Notification) -> dict:
    return {
        "id": n.id,
        "type": n.type,
        "title": n.title,
        "message": n.message,
        "severity": n.severity,
        "link": n.link,
        "is_read": n.is_read,
        "created_at": n.created_at.isoformat() if n.created_at else None,
    }


# ---------------------------------------------------------------------------------------------
# Sync routines
# ---------------------------------------------------------------------------------------------
def sync_task_notifications(db: Session, user: User) -> int:
    today = today_ist()
    tasks = (
        db.query(FarmingTask)
        .filter(
            FarmingTask.user_id == user.id,
            FarmingTask.status == "pending",
            FarmingTask.due_date <= today + timedelta(days=2),
        )
        .order_by(FarmingTask.due_date.asc())
        .all()
    )
    created = 0
    for t in tasks[:15]:
        crop = db.get(FarmerCrop, t.farmer_crop_id)
        crop_name = crop.crop.name if crop is not None and crop.crop is not None else "your crop"
        late = (today - t.due_date).days
        if late > 0:
            title = f"Overdue task: {t.title}"
            msg = f"Was due {late} day(s) ago ({t.due_date.strftime('%d %b')}) for {crop_name}."
            sev = "warning"
        elif late == 0:
            title = f"Task due today: {t.title}"
            msg = f"Due today for {crop_name}."
            sev = "info"
        else:
            title = f"Task due in {-late} day(s): {t.title}"
            msg = f"Due {t.due_date.strftime('%d %b')} for {crop_name}."
            sev = "info"
        desc = (t.description or "").strip()
        message = (msg + (" " + desc if desc else "")).strip()
        row = create_notification(
            db, user, "task", title, message[:900], severity=sev, link="/tracking",
            dedupe_key=f"task:{t.id}:{t.due_date.isoformat()}",
        )
        if row:
            created += 1
    return created


def sync_weather_notifications(db: Session, user: User, farm) -> int:
    from backend.services import weather_context, weather_service

    crop_data = None
    fc = (
        db.query(FarmerCrop)
        .filter(FarmerCrop.user_id == user.id, FarmerCrop.status == "active")
        .order_by(FarmerCrop.id.asc())
        .first()
    )
    das = None
    if fc is not None and fc.crop is not None:
        crop_data = data_loader.crops_by_slug().get(fc.crop.slug)
        if fc.sowing_date:
            das = (today_ist() - fc.sowing_date).days
    try:
        forecast = weather_context.get_cached_forecast(db, farm, fallback_state=user.state, persist=False)
    except Exception:
        return 0
    advisories = weather_service.build_advisories(forecast, crop_data, das)
    today = today_ist().isoformat()
    created = 0
    # High first, then Medium; limit per day so the inbox stays useful.
    ordered = sorted(advisories, key=lambda a: 0 if a["level"] == "High" else 1)
    for adv in ordered:
        if adv["level"] not in ("High", "Medium"):
            continue
        when = adv.get("when") or ""
        valid_marker = "".join(ch for ch in when if ch.isdigit())[:8] or today
        title = f"{adv['title']}"
        if forecast.get("is_demo"):
            title += " (demo forecast)"
        message = f"{adv['what']} When: {when}. {adv.get('during', '')}".strip()
        row = create_notification(
            db, user, "weather", title, message[:900],
            severity="critical" if adv["level"] == "High" else "warning",
            link="/weather", dedupe_key=f"weather:{adv['code']}:{valid_marker}:{today}",
        )
        if row:
            created += 1
            if created >= 3:
                break
    return created


def sync_threat_notifications(db: Session, user: User, farm) -> int:
    from backend.services import threat_service

    if farm is None and not db.query(FarmerCrop).filter(FarmerCrop.user_id == user.id, FarmerCrop.status == "active").first():
        return 0
    try:
        data = threat_service.get_crop_threats(db, user, farm, refresh=True)
    except Exception:
        return 0
    today = today_ist().isoformat()
    created = 0
    for alert in data.get("active_alerts", [])[:6]:
        title = f"{alert['risk_level']} risk: {alert['threat_name']} on {alert['crop_name']}"
        message = (
            f"{alert['risk_level']} risk (score {alert['risk_score']}/95) for {alert['threat_name']} on your "
            f"{alert['crop_name']} crop. Open Crop Threat Intelligence to see the symptoms to scout for and safe preventive steps. "
            "This is a risk indicator based on crop stage and weather, not a confirmed diagnosis."
        )
        row = create_notification(
            db, user, "threat", title, message,
            severity="critical" if alert["risk_level"] == "High" else "warning",
            link="/threats",
            dedupe_key=f"threat:{alert['farmer_crop_id']}:{alert['threat_code']}:{today}",
        )
        if row:
            created += 1
    return created


def sync_market_notifications(db: Session, user: User) -> int:
    from backend.services import market_service
    from backend.services.alert_service import evaluate_alerts

    created = 0
    try:
        for _ in evaluate_alerts(db, user):
            created += 1
    except Exception:
        db.rollback()
    prefs = get_prefs(user)
    if prefs.get("market_updates"):
        data = market_service.current_prices(db, commodity=None, limit=1)
        if data.get("price_date"):
            row = create_notification(
                db, user, "market", "Fresh market prices are available",
                f"Latest price observations are dated {data['price_date']}"
                + (" (demonstration dataset)." if data.get("is_demo") else " (live data.gov.in / AGMARKNET).")
                + " Open Market Price Intelligence to review movers for your crops.",
                severity="info", link="/market", dedupe_key=f"market_digest:{data['price_date']}",
            )
            if row:
                created += 1
    return created


def sync_notifications(db: Session, user: User, farm=None) -> dict:
    """Refresh all notification sources for the user. Safe to call often — every notification is deduped."""
    if farm is None:
        from backend.models import Farm

        farm = db.query(Farm).filter(Farm.user_id == user.id).first()
    by_type = {
        "task": sync_task_notifications(db, user),
        "weather": sync_weather_notifications(db, user, farm),
        "threat": sync_threat_notifications(db, user, farm),
        "market": sync_market_notifications(db, user),
    }
    return {"created": sum(by_type.values()), "by_type": by_type}


def sync_type(db: Session, user: User, ntype: str, farm=None) -> int:
    if ntype == "general":
        row = create_notification(
            db, user, "general", "Welcome to Smart Farmer",
            "Your in-app notifications will show task reminders, weather advisories, crop threat alerts and price alerts here.",
            severity="info", link="/notifications", dedupe_key=f"welcome:{user.id}",
        )
        return 1 if row else 0
    if farm is None:
        from backend.models import Farm

        farm = db.query(Farm).filter(Farm.user_id == user.id).first()
    if ntype == "task":
        return sync_task_notifications(db, user)
    if ntype == "weather":
        return sync_weather_notifications(db, user, farm)
    if ntype == "threat":
        return sync_threat_notifications(db, user, farm)
    if ntype == "market":
        return sync_market_notifications(db, user)
    raise ValueError("Unknown notification type.")


# ---------------------------------------------------------------------------------------------
# Inbox operations
# ---------------------------------------------------------------------------------------------
def list_notifications(
    db: Session, user: User, unread_only: bool = False, ntype: str | None = None, limit: int = 50, offset: int = 0
) -> dict:
    q = db.query(Notification).filter(Notification.user_id == user.id)
    if unread_only:
        q = q.filter(Notification.is_read.is_(False))
    if ntype:
        q = q.filter(Notification.type == ntype)
    total = q.count()
    rows = (
        q.order_by(Notification.created_at.desc(), Notification.id.desc())
        .offset(max(0, offset))
        .limit(max(1, min(200, limit)))
        .all()
    )
    unread = db.query(Notification).filter(Notification.user_id == user.id, Notification.is_read.is_(False)).count()
    return {
        "items": [serialize_notification(n) for n in rows],
        "total": total,
        "unread_count": unread,
        "limit": limit,
        "offset": offset,
        "prefs": get_prefs(user),
        "channels_note": CHANNEL_NOTE,
    }


def mark_read(db: Session, user: User, notification_id: int, is_read: bool = True) -> Notification | None:
    row = db.query(Notification).filter(Notification.id == notification_id, Notification.user_id == user.id).first()
    if not row:
        return None
    row.is_read = is_read
    db.commit()
    db.refresh(row)
    return row


def mark_all_read(db: Session, user: User) -> int:
    rows = db.query(Notification).filter(Notification.user_id == user.id, Notification.is_read.is_(False)).all()
    for r in rows:
        r.is_read = True
    db.commit()
    return len(rows)


def delete_notification(db: Session, user: User, notification_id: int) -> bool:
    row = db.query(Notification).filter(Notification.id == notification_id, Notification.user_id == user.id).first()
    if not row:
        return False
    db.delete(row)
    db.commit()
    return True


def clear_read(db: Session, user: User) -> int:
    rows = db.query(Notification).filter(Notification.user_id == user.id, Notification.is_read.is_(True)).all()
    for r in rows:
        db.delete(r)
    db.commit()
    return len(rows)


def update_prefs(db: Session, user: User, payload: dict) -> dict:
    prefs = get_prefs(user)
    for key in ("task_reminders", "weather_alerts", "threat_alerts", "price_alerts", "market_updates"):
        if key in payload and payload[key] is not None:
            prefs[key] = bool(payload[key])
    if isinstance(payload.get("channels"), dict):
        for ch in ("in_app", "sms", "whatsapp", "email"):
            if ch in payload["channels"] and payload["channels"][ch] is not None:
                prefs["channels"][ch] = bool(payload["channels"][ch])
    if not prefs["channels"].get("in_app", True):
        # In-app is the only delivery channel in this build; keep it on so the inbox keeps working.
        prefs["channels"]["in_app"] = True
    user.notification_prefs = prefs
    db.commit()
    db.refresh(user)
    return prefs
