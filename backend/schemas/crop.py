import re
from datetime import date

from pydantic import BaseModel, Field, field_validator, model_validator

from backend.schemas.farm import (
    AREA_UNITS,
    IRRIGATION_METHODS,
    SEASONS,
    SOIL_TYPES,
    WATER_AVAILABILITY,
    resolve_state_district,
)
from backend.services import data_loader
from backend.utils.time import today_ist


class RecommendIn(BaseModel):
    state: str = Field(min_length=2, max_length=80)
    district: str | None = Field(None, max_length=80)
    season: str
    soil_type: str
    soil_ph: float | None = Field(None, ge=3.0, le=10.0)
    land_area: float | None = Field(None, gt=0, le=100000)
    area_unit: str = "acre"
    water_availability: str
    irrigation_method: str
    temperature_c: float | None = Field(None, ge=-10, le=55)
    expected_rainfall_mm: float | None = Field(None, ge=0, le=6000)
    crop_preference: str | None = Field(None, max_length=80)
    top_n: int = Field(5, ge=1, le=14)

    @field_validator("crop_preference")
    @classmethod
    def _pref(cls, v):
        if v is None:
            return None
        v = re.sub(r"\s+", " ", str(v)).strip()
        return v or None

    @model_validator(mode="after")
    def _validate(self):
        state, district = resolve_state_district(self.state, self.district)
        self.state, self.district = state, district
        if self.season not in SEASONS:
            raise ValueError("Choose a season (Kharif, Rabi or Zaid).")
        if self.soil_type not in SOIL_TYPES:
            raise ValueError("Choose a soil type from the list.")
        if self.area_unit not in AREA_UNITS:
            raise ValueError("Choose a valid area unit.")
        if self.water_availability not in WATER_AVAILABILITY:
            raise ValueError("Choose a water availability option.")
        if self.irrigation_method not in IRRIGATION_METHODS:
            raise ValueError("Choose an irrigation method.")
        return self

    def engine_inputs(self) -> dict:
        data = self.model_dump(exclude={"top_n"})
        return data


class CompareIn(RecommendIn):
    crop_slugs: list[str] = Field(min_length=2, max_length=6)

    @field_validator("crop_slugs")
    @classmethod
    def _slugs(cls, v):
        valid = data_loader.crops_by_slug()
        cleaned: list[str] = []
        for slug in v:
            s = str(slug).strip().lower()
            if s not in valid:
                raise ValueError(f"Unknown crop '{slug}'.")
            if s not in cleaned:
                cleaned.append(s)
        if len(cleaned) < 2:
            raise ValueError("Choose at least two different crops to compare.")
        return cleaned


class FarmerCropIn(BaseModel):
    crop_slug: str
    variety: str | None = Field(None, max_length=120)
    sowing_date: date
    area_used: float | None = Field(None, gt=0, le=100000)
    area_unit: str = "acre"

    @field_validator("crop_slug")
    @classmethod
    def _slug(cls, v: str) -> str:
        s = str(v or "").strip().lower()
        if s not in data_loader.crops_by_slug():
            raise ValueError("Choose a crop from the catalogue.")
        return s

    @field_validator("variety")
    @classmethod
    def _variety(cls, v):
        if v is None:
            return None
        v = str(v).strip()
        return v[:120] or None

    @model_validator(mode="after")
    def _validate(self):
        if self.area_unit not in AREA_UNITS:
            raise ValueError("Choose a valid area unit.")
        today = today_ist()
        if self.sowing_date > today:
            raise ValueError("Sowing date cannot be in the future. Pick the date you sowed or plan to add the crop after sowing.")
        if (today - self.sowing_date).days > 400:
            raise ValueError("Sowing date is more than 400 days ago. Add a more recent sowing so the crop calendar stays useful.")
        return self


class FarmerCropUpdateIn(BaseModel):
    variety: str | None = Field(None, max_length=120)
    sowing_date: date | None = None
    area_used: float | None = Field(None, gt=0, le=100000)
    area_unit: str | None = None
    status: str | None = None

    @field_validator("area_unit")
    @classmethod
    def _unit(cls, v):
        if v is not None and v not in AREA_UNITS:
            raise ValueError("Choose a valid area unit.")
        return v

    @field_validator("status")
    @classmethod
    def _status(cls, v):
        if v is not None and v not in ("active", "harvested"):
            raise ValueError("Status must be 'active' or 'harvested'.")
        return v

    @field_validator("variety")
    @classmethod
    def _variety(cls, v):
        if v is None:
            return None
        v = str(v).strip()
        return v[:120] or None

    @model_validator(mode="after")
    def _validate(self):
        if self.sowing_date is not None:
            today = today_ist()
            if self.sowing_date > today:
                raise ValueError("Sowing date cannot be in the future.")
            if (today - self.sowing_date).days > 400:
                raise ValueError("Sowing date is more than 400 days ago.")
        return self
