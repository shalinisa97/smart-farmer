"""Crop calendar helpers shared by weather, threat, chat and tracking services."""
from __future__ import annotations

from datetime import date


def days_after_sowing(sowing_date: date | None, on_date: date | None = None) -> int | None:
    if not sowing_date:
        return None
    return (on_date or date.today()) - sowing_date


def stage_for_das(crop_data: dict, das: int | None) -> dict | None:
    """Return the growth stage dict that contains the given days-after-sowing value."""
    stages = crop_data.get("stages") or []
    if not stages:
        return None
    if das is None:
        return None
    if das < stages[0]["start_day"]:
        return stages[0]
    for stage in stages:
        if stage["start_day"] <= das <= stage["end_day"]:
            return stage
    return stages[-1]


def stage_name_for_das(crop_data: dict, das: int | None) -> str | None:
    stage = stage_for_das(crop_data, das)
    return stage["name"] if stage else None


def stage_progress(crop_data: dict, das: int | None) -> dict:
    """Describe where the crop is in its life cycle (for UI progress bars and reports)."""
    stages = crop_data.get("stages") or []
    duration = crop_data.get("duration_max_days", 0)
    if das is None:
        return {"stage": None, "stage_index": None, "stage_count": len(stages), "days_after_sowing": None, "progress_pct": 0, "days_to_harvest": None}
    stage = stage_for_das(crop_data, das)
    idx = stages.index(stage) if stage in stages else None
    pct = max(0, min(100, round(das / duration * 100))) if duration else 0
    return {
        "stage": stage["name"] if stage else None,
        "stage_index": idx,
        "stage_count": len(stages),
        "days_after_sowing": das,
        "progress_pct": pct,
        "days_to_harvest": max(0, duration - das) if duration else None,
    }
