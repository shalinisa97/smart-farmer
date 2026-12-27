"""Idempotent database seeding: crop catalogue, demonstration market data and the demo farmer.

The demo account exists so the complete 15-step journey can be explored immediately. All market
values in the demo dataset are simulated and clearly labelled as such throughout the app; the demo
farm's soil type and pH are illustrative self-reported values, not a soil test.
"""
from __future__ import annotations

import logging
from datetime import datetime, time as dtime, timedelta

from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.core.security import hash_password
from backend.models import Farm, FarmLocation, FarmerCrop, FarmingTask, User
from backend.models.user import default_prefs
from backend.services import (
    alert_service,
    calendar_service,
    crop_stages,
    data_loader,
    demo_market,
    market_service,
    notification_service,
    tracking_service,
)
from backend.utils.time import today_ist

logger = logging.getLogger(__name__)

DEMO_EMAIL = "demo@smartfarmer.in"
DEMO_PASSWORD = "Smart@123"


def seed_catalog(db: Session) -> int:
    return data_loader.seed_crop_catalog(db)


def ensure_demo_market(db: Session) -> dict:
    return demo_market.ensure_market_demo(db, today=today_ist())


def _ensure_demo_user(db: Session) -> User:
    user = db.query(User).filter(User.email == DEMO_EMAIL).first()
    if user is not None:
        return user
    user = User(
        full_name="Demo Farmer",
        email=DEMO_EMAIL,
        phone="9876543210",
        password_hash=hash_password(DEMO_PASSWORD),
        state="Karnataka",
        district="Mysuru",
        village="Hadinaru",
        role="farmer",
        notification_prefs=default_prefs(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _ensure_demo_farm(db: Session, user: User) -> Farm:
    farm = db.query(Farm).filter(Farm.user_id == user.id).first()
    if farm is not None:
        return farm
    farm = Farm(
        user_id=user.id,
        name="Demo Farm, Mysuru",
        state="Karnataka",
        district="Mysuru",
        village="Hadinaru",
        latitude=12.2958,
        longitude=76.6394,
        location_source="manual",
        total_area=2.5,
        area_unit="acre",
        soil_type="loamy",
        soil_ph=7.2,
        water_availability="limited",
        irrigation_method="rainfed",
        farming_season="rabi",
        previous_crops="Rice (kharif), onion (rabi) — illustrative demo history",
    )
    db.add(farm)
    db.flush()
    db.add(
        FarmLocation(
            farm_id=farm.id,
            label=farm.name,
            state=farm.state,
            district=farm.district,
            village=farm.village,
            latitude=farm.latitude,
            longitude=farm.longitude,
            source="manual",
            is_primary=True,
        )
    )
    db.commit()
    db.refresh(farm)
    return farm


def _ensure_demo_crop(db: Session, user: User, farm: Farm) -> FarmerCrop:
    existing = db.query(FarmerCrop).filter(FarmerCrop.user_id == user.id).order_by(FarmerCrop.id.asc()).first()
    if existing is not None:
        return existing
    today = today_ist()
    crop = data_loader.crops_by_slug()["chickpea"]
    sowing = today - timedelta(days=35)
    fc = FarmerCrop(
        user_id=user.id,
        farm_id=farm.id,
        crop_id=data_loader_crop_id(db, "chickpea"),
        variety="Annigeri-1 / BGD-103 (Karnataka rabi chickpea)",
        sowing_date=sowing,
        area_used=2.0,
        area_unit="acre",
        status="active",
    )
    db.add(fc)
    db.flush()
    tasks = calendar_service.sync_crop_tasks(db, fc, commit=False)
    # A few completed early tasks so tracking behaves like a field in use (demo history).
    for t in tasks:
        if t.due_date <= today - timedelta(days=12) and t.category in ("land_preparation", "sowing", "irrigation", "nutrient"):
            t.status = "completed"
            t.completed_at = datetime.combine(t.due_date, dtime(9, 0))
    db.commit()
    db.refresh(fc)

    # Sample field observations (illustrative demo entries).
    for days_ago, height, note in (
        (28, 9.0, "Seedling stand looks even; slight yellowing on a few lower leaves at the field edge."),
        (19, 17.5, "First irrigation given; plants recovering well. Hand-weeded the bund side rows."),
        (8, 26.0, "Flowering has started. Scouting notes: a few leaves with small holes near the southern border."),
    ):
        try:
            tracking_service.add_growth_record(
                db,
                user,
                fc,
                {
                    "recorded_at": max(sowing, today - timedelta(days=days_ago)),
                    "stage": crop_stages.stage_name_for_das(crop, max(0, 35 - days_ago)),
                    "plant_height_cm": height,
                    "irrigation_done": days_ago in (19, 8),
                    "notes": note,
                    "pest_observation": "Small leaf holes seen on a few plants near the border (demo observation)." if days_ago == 8 else None,
                },
            )
        except ValueError:
            db.rollback()
    return fc


def data_loader_crop_id(db: Session, slug: str) -> int:
    from backend.models import CropCatalog

    row = db.query(CropCatalog).filter(CropCatalog.slug == slug).first()
    if row is None:
        seed_catalog(db)
        row = db.query(CropCatalog).filter(CropCatalog.slug == slug).first()
    return row.id


def _ensure_demo_expenses(db: Session, user: User, fc: FarmerCrop) -> None:
    existing = market_service.list_expenses(db, user)
    if existing["count"]:
        return
    today = today_ist()
    for amount, category, description, days_ago in (
        (1800.0, "Seeds", "Certified chickpea seed, 2 acres (illustrative demo expense)", 35),
        (2600.0, "Land preparation", "One ploughing and harrowing (illustrative demo expense)", 36),
        (2100.0, "Fertiliser", "Basal fertiliser as per soil-test recommendation (illustrative demo expense)", 34),
    ):
        try:
            market_service.add_expense(
                db,
                user,
                {
                    "amount": amount,
                    "category": category,
                    "description": description,
                    "expense_date": today - timedelta(days=days_ago),
                    "farmer_crop_id": fc.id,
                },
            )
        except ValueError:
            db.rollback()


def _ensure_demo_alert(db: Session, user: User) -> None:
    if alert_service.list_alerts(db, user):
        return
    try:
        prices = market_service.current_prices(db, commodity="Bengal Gram", variety="Desi", market="Mysuru", state="Karnataka")
        rows = prices.get("rows") or []
        base = rows[0]["modal_price"] if rows else 5000.0
        alert_service.create_alert(
            db,
            user,
            {
                "commodity": "Bengal Gram",
                "market": "Mysuru",
                "state": "Karnataka",
                "alert_type": "target_above",
                "threshold_value": round(base * 1.05, 0),
            },
        )
    except ValueError:
        db.rollback()


def seed_demo(db: Session) -> dict:
    """Create the demo farmer, farm, chickpea crop, observations, expenses and one price alert."""
    if not settings.seed_demo_user:
        return {"seeded": False, "reason": "SEED_DEMO_USER is false"}
    user = _ensure_demo_user(db)
    farm = _ensure_demo_farm(db, user)
    fc = _ensure_demo_crop(db, user, farm)
    _ensure_demo_expenses(db, user, fc)
    _ensure_demo_alert(db, user)
    try:
        notification_service.sync_notifications(db, user, farm)
    except Exception:  # noqa: BLE001 - seeding notifications is best-effort
        db.rollback()
    return {"seeded": True, "email": DEMO_EMAIL, "user_id": user.id, "farm_id": farm.id, "crop_id": fc.id}


def ensure_notification_digest(db: Session, user: User, farm: Farm | None) -> None:
    try:
        notification_service.sync_notifications(db, user, farm)
    except Exception:
        db.rollback()
