"""Cached access to the JSON knowledge files shipped with the project."""
import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from backend.core.config import DATA_DIR
from backend.models import CropCatalog


def _load(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def crops() -> list[dict]:
    items: list[dict] = []
    for f in sorted((DATA_DIR / "crop_data").glob("crops_part*.json")):
        items.extend(_load(f))
    return items


@lru_cache(maxsize=1)
def crops_by_slug() -> dict[str, dict]:
    return {c["slug"]: c for c in crops()}


@lru_cache(maxsize=1)
def threats() -> list[dict]:
    return _load(DATA_DIR / "crop_data" / "threats.json")["threats"]


@lru_cache(maxsize=1)
def threat_meta() -> dict:
    data = _load(DATA_DIR / "crop_data" / "threats.json")
    return {k: v for k, v in data.items() if k != "threats"}


@lru_cache(maxsize=1)
def regions() -> dict:
    raw = _load(DATA_DIR / "crop_data" / "regions.json")
    return {
        "meta": raw.get("_meta", {}),
        "seasons": raw["seasons"],
        "states": raw["states"],
    }


@lru_cache(maxsize=1)
def states_by_name() -> dict[str, dict]:
    return {s["name"]: s for s in regions()["states"]}


@lru_cache(maxsize=1)
def market_config() -> dict:
    return _load(DATA_DIR / "crop_data" / "market_commodities.json")


@lru_cache(maxsize=1)
def knowledge_docs() -> list[dict]:
    return _load(DATA_DIR / "agricultural_knowledge" / "knowledge.json")["documents"]


CROP_COLUMNS = set(CropCatalog.__table__.columns.keys())


def seed_crop_catalog(db: Session) -> int:
    """Insert or update crop catalog rows from the versioned JSON data files."""
    count = 0
    for item in crops():
        payload = {k: v for k, v in item.items() if k in CROP_COLUMNS}
        existing = db.query(CropCatalog).filter(CropCatalog.slug == item["slug"]).first()
        if existing:
            for k, v in payload.items():
                if k not in ("id", "updated_at"):
                    setattr(existing, k, v)
        else:
            db.add(CropCatalog(**payload))
        count += 1
    db.commit()
    return count
