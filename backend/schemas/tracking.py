from datetime import date

from pydantic import BaseModel, Field, field_validator

from backend.services.tracking_service import TASK_CATEGORIES


class GrowthRecordIn(BaseModel):
    recorded_at: date | None = None
    stage: str | None = Field(None, max_length=80)
    plant_height_cm: float | None = Field(None, ge=0, le=2000)
    irrigation_done: bool = False
    fertilizer_applied: str | None = Field(None, max_length=255)
    pest_observation: str | None = Field(None, max_length=2000)
    disease_symptoms: str | None = Field(None, max_length=2000)
    notes: str | None = Field(None, max_length=2000)
    photo_url: str | None = Field(None, max_length=255)


class GrowthRecordUpdateIn(BaseModel):
    recorded_at: date | None = None
    stage: str | None = Field(None, max_length=80)
    plant_height_cm: float | None = Field(None, ge=0, le=2000)
    irrigation_done: bool | None = None
    fertilizer_applied: str | None = Field(None, max_length=255)
    pest_observation: str | None = Field(None, max_length=2000)
    disease_symptoms: str | None = Field(None, max_length=2000)
    notes: str | None = Field(None, max_length=2000)
    photo_url: str | None = Field(None, max_length=255)


class TaskIn(BaseModel):
    farmer_crop_id: int = Field(gt=0)
    title: str = Field(min_length=2, max_length=200)
    description: str | None = Field(None, max_length=2000)
    category: str = "general"
    due_date: date | None = None
    stage: str | None = Field(None, max_length=80)

    @field_validator("title")
    @classmethod
    def _title(cls, v: str) -> str:
        v = " ".join(str(v or "").split())
        if len(v) < 2:
            raise ValueError("Enter a title for the task.")
        return v

    @field_validator("category")
    @classmethod
    def _cat(cls, v: str) -> str:
        v = str(v or "general").strip().lower()
        if v not in TASK_CATEGORIES:
            raise ValueError("Choose a valid task category.")
        return v


class TaskToggleIn(BaseModel):
    completed: bool | None = None
