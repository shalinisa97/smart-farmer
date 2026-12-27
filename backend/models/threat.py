from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from backend.database.base import Base
from backend.utils.time import utcnow


class ThreatAlert(Base):
    """A crop threat assessed for one of the farmer's crops (latest state, history in notifications)."""

    __tablename__ = "threat_alerts"
    __table_args__ = (UniqueConstraint("farmer_crop_id", "threat_code", name="uq_threat_per_crop"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    farm_id: Mapped[int | None] = mapped_column(ForeignKey("farms.id", ondelete="SET NULL"), nullable=True)
    farmer_crop_id: Mapped[int] = mapped_column(ForeignKey("farmer_crops.id", ondelete="CASCADE"), index=True)
    threat_code: Mapped[str] = mapped_column(String(80), nullable=False)
    threat_name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(50), nullable=False)
    risk_level: Mapped[str] = mapped_column(String(10), default="Low")
    risk_score: Mapped[int] = mapped_column(Integer, default=0)
    summary: Mapped[str] = mapped_column(Text, default="")
    symptoms: Mapped[list] = mapped_column(JSON, default=list)
    causes: Mapped[list] = mapped_column(JSON, default=list)
    prevention: Mapped[list] = mapped_column(JSON, default=list)
    next_steps: Mapped[list] = mapped_column(JSON, default=list)
    triggered_by: Mapped[list] = mapped_column(JSON, default=list)
    stage: Mapped[str | None] = mapped_column(String(80), nullable=True)
    status: Mapped[str] = mapped_column(String(15), default="active")  # active | resolved
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)


class CropImage(Base):
    """Uploaded crop photo with optional ML prediction metadata (never presented as a confirmed diagnosis)."""

    __tablename__ = "crop_images"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    farmer_crop_id: Mapped[int | None] = mapped_column(
        ForeignKey("farmer_crops.id", ondelete="SET NULL"), nullable=True
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    original_name: Mapped[str] = mapped_column(String(255), default="")
    content_type: Mapped[str] = mapped_column(String(60), default="image/jpeg")
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    predicted_label: Mapped[str | None] = mapped_column(String(160), nullable=True)
    predicted_crop: Mapped[str | None] = mapped_column(String(80), nullable=True)
    predicted_condition: Mapped[str | None] = mapped_column(String(160), nullable=True)
    is_healthy: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    model_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="completed")
    advisory: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_demo_model: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
