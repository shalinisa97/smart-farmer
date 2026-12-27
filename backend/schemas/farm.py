import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from backend.services import crop_engine, data_loader

AREA_UNITS = ("acre", "hectare", "bigha", "guntha")
SOIL_TYPES = tuple(crop_engine.SOIL_LABELS.keys())
WATER_AVAILABILITY = ("abundant", "moderate", "limited", "rainfed")
IRRIGATION_METHODS = ("drip", "sprinkler", "flood", "furrow", "rainfed")
SEASONS = ("kharif", "rabi", "zaid")


def resolve_state_district(state: str, district: str | None = None) -> tuple[str, str | None]:
    """Validate state and district against the canonical list; returns canonical names."""
    states = data_loader.states_by_name()
    by_lower = {name.lower(): name for name in states}
    canonical_state = by_lower.get((state or "").strip().lower())
    if not canonical_state:
        raise ValueError("Choose a state from the list.")
    canonical_district = None
    if district is not None and str(district).strip():
        wanted = str(district).strip().lower()
        for d in states[canonical_state]["districts"]:
            if d.lower() == wanted:
                canonical_district = d
                break
        if canonical_district is None:
            raise ValueError("Choose a district from the selected state.")
    return canonical_state, canonical_district


class _LocationMixin(BaseModel):
    state: str = Field(min_length=2, max_length=80)
    district: str | None = Field(None, max_length=80)


class FarmIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    state: str = Field(min_length=2, max_length=80)
    district: str = Field(min_length=2, max_length=80)
    village: str = Field(min_length=1, max_length=120)
    latitude: float | None = Field(None, ge=-90, le=90)
    longitude: float | None = Field(None, ge=-180, le=180)
    location_source: str | None = None
    total_area: float = Field(gt=0, le=100000)
    area_unit: str = "acre"
    soil_type: str
    soil_ph: float | None = Field(None, ge=3.0, le=10.0)
    water_availability: str
    irrigation_method: str
    farming_season: str
    previous_crops: str | None = Field(None, max_length=500)

    @field_validator("name", "village")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = re.sub(r"\s+", " ", str(v or "")).strip()
        if not v:
            raise ValueError("This field is required.")
        return v

    @field_validator("previous_crops")
    @classmethod
    def _strip_prev(cls, v):
        if v is None:
            return None
        v = str(v).strip()
        return v or None

    @model_validator(mode="after")
    def _validate(self):
        state, district = resolve_state_district(self.state, self.district)
        self.state, self.district = state, district
        if self.area_unit not in AREA_UNITS:
            raise ValueError("Choose a valid area unit.")
        if self.soil_type not in SOIL_TYPES:
            raise ValueError("Choose a soil type from the list.")
        if self.water_availability not in WATER_AVAILABILITY:
            raise ValueError("Choose a water availability option.")
        if self.irrigation_method not in IRRIGATION_METHODS:
            raise ValueError("Choose an irrigation method.")
        if self.farming_season not in SEASONS:
            raise ValueError("Choose a season.")
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Enter both latitude and longitude, or leave both blank.")
        if self.latitude is not None:
            # Rough India bounding box so obviously wrong coordinates are caught early.
            if not (6.0 <= self.latitude <= 38.0 and 67.0 <= self.longitude <= 98.5):
                raise ValueError("Those coordinates are outside India. Enter your farm's latitude and longitude in India, or leave both blank.")
            self.location_source = self.location_source if self.location_source in ("gps", "manual", "map") else "manual"
        else:
            self.location_source = None
        return self


class FarmLocationIn(BaseModel):
    latitude: float = Field(ge=6.0, le=38.0)
    longitude: float = Field(ge=67.0, le=98.5)
    label: str | None = Field(None, max_length=120)
    source: Literal["gps", "manual", "map"] = "gps"
