from datetime import date, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base
from backend.utils.time import utcnow


class CropCatalog(Base):
    """Static agronomic knowledge for each crop: requirement ranges + full cultivation guide."""

    __tablename__ = "crop_catalog"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(60), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    local_names: Mapped[list] = mapped_column(JSON, default=list)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    commodity: Mapped[str] = mapped_column(String(80), default="")
    default_variety: Mapped[str] = mapped_column(String(100), default="")
    image: Mapped[str] = mapped_column(String(255), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    soil_types: Mapped[list] = mapped_column(JSON, default=list)
    ph_min: Mapped[float] = mapped_column(Float, nullable=False)
    ph_max: Mapped[float] = mapped_column(Float, nullable=False)
    temp_min_c: Mapped[float] = mapped_column(Float, nullable=False)
    temp_max_c: Mapped[float] = mapped_column(Float, nullable=False)
    rainfall_min_mm: Mapped[float] = mapped_column(Float, nullable=False)
    rainfall_max_mm: Mapped[float] = mapped_column(Float, nullable=False)
    water_requirement: Mapped[str] = mapped_column(String(10), nullable=False)  # low | medium | high
    irrigation_critical: Mapped[list] = mapped_column(JSON, default=list)
    duration_min_days: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_max_days: Mapped[int] = mapped_column(Integer, nullable=False)
    seasons: Mapped[list] = mapped_column(JSON, default=list)
    sowing_window: Mapped[str] = mapped_column(String(120), default="")
    harvest_window: Mapped[str] = mapped_column(String(120), default="")
    input_cost_min: Mapped[float] = mapped_column(Float, default=0)
    input_cost_max: Mapped[float] = mapped_column(Float, default=0)
    yield_min: Mapped[float] = mapped_column(Float, default=0)
    yield_max: Mapped[float] = mapped_column(Float, default=0)
    yield_note: Mapped[str] = mapped_column(String(255), default="")
    risks: Mapped[list] = mapped_column(JSON, default=list)
    states: Mapped[list] = mapped_column(JSON, default=list)
    npk_note: Mapped[str] = mapped_column(Text, default="")
    seed_rate: Mapped[str] = mapped_column(String(255), default="")
    spacing: Mapped[str] = mapped_column(String(255), default="")
    varieties: Mapped[list] = mapped_column(JSON, default=list)
    stages: Mapped[list] = mapped_column(JSON, default=list)
    guide: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)


class CropRecommendation(Base):
    """Saved record of every recommendation request (transparent history)."""

    __tablename__ = "crop_recommendations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    farm_id: Mapped[int | None] = mapped_column(ForeignKey("farms.id", ondelete="SET NULL"), nullable=True)
    input_data: Mapped[dict] = mapped_column(JSON, default=dict)
    results: Mapped[dict] = mapped_column(JSON, default=dict)
    top_crop_slug: Mapped[str | None] = mapped_column(String(60), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class FarmerCrop(Base):
    """A crop the farmer has selected to grow (the hub for guide, calendar and tracking)."""

    __tablename__ = "farmer_crops"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    farm_id: Mapped[int | None] = mapped_column(ForeignKey("farms.id", ondelete="SET NULL"), nullable=True)
    crop_id: Mapped[int] = mapped_column(ForeignKey("crop_catalog.id"), nullable=False)
    variety: Mapped[str | None] = mapped_column(String(120), nullable=True)
    sowing_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    area_used: Mapped[float | None] = mapped_column(Float, nullable=True)
    area_unit: Mapped[str] = mapped_column(String(20), default="acre")
    status: Mapped[str] = mapped_column(String(20), default="active")  # active | harvested
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    crop: Mapped[CropCatalog] = relationship(lazy="joined")


class CropGrowthRecord(Base):
    __tablename__ = "crop_growth_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    farmer_crop_id: Mapped[int] = mapped_column(ForeignKey("farmer_crops.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    recorded_at: Mapped[date] = mapped_column(Date, nullable=False)
    stage: Mapped[str | None] = mapped_column(String(80), nullable=True)
    plant_height_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    irrigation_done: Mapped[bool] = mapped_column(Boolean, default=False)
    fertilizer_applied: Mapped[str | None] = mapped_column(String(255), nullable=True)
    pest_observation: Mapped[str | None] = mapped_column(Text, nullable=True)
    disease_symptoms: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    photo_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class FarmingTask(Base):
    __tablename__ = "farming_tasks"
    __table_args__ = (UniqueConstraint("farmer_crop_id", "auto_key", name="uq_task_auto_key"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    farmer_crop_id: Mapped[int] = mapped_column(ForeignKey("farmer_crops.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(30), default="general")
    stage: Mapped[str | None] = mapped_column(String(80), nullable=True)
    due_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending | completed
    is_auto: Mapped[bool] = mapped_column(Boolean, default=True)
    auto_key: Mapped[str | None] = mapped_column(String(120), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
