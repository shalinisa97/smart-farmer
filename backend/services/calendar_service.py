"""Auto-generate the farming calendar (tasks) for a selected crop from its stage templates."""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy.orm import Session

from backend.models import FarmerCrop, FarmingTask
from backend.services import data_loader


def sync_crop_tasks(db: Session, farmer_crop: FarmerCrop, commit: bool = True) -> list[FarmingTask]:
    """Create/refresh pending automatic tasks for a FarmerCrop.

    - Completed tasks are never touched (history is preserved).
    - Manual tasks (is_auto=False) are never touched.
    - Pending auto tasks are re-dated when the sowing date changes.
    - Auto tasks whose template was removed are deleted only while still pending.
    """
    crop_data = data_loader.crops_by_slug().get(farmer_crop.crop.slug if farmer_crop.crop else "")
    existing = db.query(FarmingTask).filter(FarmingTask.farmer_crop_id == farmer_crop.id).all()
    by_key = {t.auto_key: t for t in existing if t.is_auto and t.auto_key}
    template_keys: set[str] = set()

    if crop_data and farmer_crop.sowing_date:
        for s_idx, stage in enumerate(crop_data.get("stages") or []):
            for t_idx, task in enumerate(stage.get("tasks") or []):
                key = f"auto:{s_idx}:{t_idx}"
                template_keys.add(key)
                due = farmer_crop.sowing_date + timedelta(days=int(task.get("offset_days", 0)))
                fields = {
                    "title": task["title"],
                    "description": task.get("description", ""),
                    "category": task.get("category", "general"),
                    "stage": stage.get("name"),
                    "due_date": due,
                    "is_auto": True,
                }
                current = by_key.get(key)
                if current is None:
                    db.add(
                        FarmingTask(
                            farmer_crop_id=farmer_crop.id,
                            user_id=farmer_crop.user_id,
                            status="pending",
                            auto_key=key,
                            **fields,
                        )
                    )
                elif current.status == "pending":
                    for k, v in fields.items():
                        setattr(current, k, v)

    for t in existing:
        if t.is_auto and t.auto_key and t.auto_key not in template_keys and t.status == "pending":
            db.delete(t)

    if commit:
        db.commit()
    else:
        db.flush()
    return (
        db.query(FarmingTask)
        .filter(FarmingTask.farmer_crop_id == farmer_crop.id)
        .order_by(FarmingTask.due_date.asc(), FarmingTask.id.asc())
        .all()
    )
