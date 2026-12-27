from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from backend.database.base import Base
from backend.utils.time import utcnow


class MarketPrice(Base):
    """One price observation per commodity/variety/market/day/source. Rows are append-only (never updated in place)."""

    __tablename__ = "market_prices"
    __table_args__ = (
        UniqueConstraint("commodity", "variety", "market", "price_date", "source", name="uq_price_observation"),
        Index("ix_price_lookup", "commodity", "state", "market", "price_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    commodity: Mapped[str] = mapped_column(String(80), nullable=False)
    variety: Mapped[str] = mapped_column(String(100), default="Other", nullable=False)
    market: Mapped[str] = mapped_column(String(120), nullable=False)
    district: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    state: Mapped[str] = mapped_column(String(80), nullable=False)
    price_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    min_price: Mapped[float] = mapped_column(Float, nullable=False)
    max_price: Mapped[float] = mapped_column(Float, nullable=False)
    modal_price: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String(30), default="INR/quintal", nullable=False)
    source: Mapped[str] = mapped_column(String(160), nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    fetched_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class MarketArrivals(Base):
    __tablename__ = "market_arrivals"
    __table_args__ = (
        UniqueConstraint("commodity", "variety", "market", "arrival_date", "source", name="uq_arrival_observation"),
        Index("ix_arrival_lookup", "commodity", "market", "arrival_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    commodity: Mapped[str] = mapped_column(String(80), nullable=False)
    variety: Mapped[str] = mapped_column(String(100), default="Other", nullable=False)
    market: Mapped[str] = mapped_column(String(120), nullable=False)
    district: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    state: Mapped[str] = mapped_column(String(80), nullable=False)
    arrival_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    quantity_quintals: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String(30), default="quintals", nullable=False)
    source: Mapped[str] = mapped_column(String(160), nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    fetched_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class PricePrediction(Base):
    __tablename__ = "price_predictions"
    __table_args__ = (
        UniqueConstraint("commodity", "variety", "market", "price_date", "target_date", "model_name", name="uq_forecast"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    commodity: Mapped[str] = mapped_column(String(80), nullable=False)
    variety: Mapped[str] = mapped_column(String(100), default="Other", nullable=False)
    market: Mapped[str] = mapped_column(String(120), nullable=False)
    state: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    price_date: Mapped[date] = mapped_column(Date, nullable=False)  # last actual observation date
    target_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    horizon_day: Mapped[int] = mapped_column(Integer, nullable=False)
    predicted_modal_price: Mapped[float] = mapped_column(Float, nullable=False)
    lower_bound: Mapped[float] = mapped_column(Float, nullable=False)
    upper_bound: Mapped[float] = mapped_column(Float, nullable=False)
    expected_change_pct: Mapped[float] = mapped_column(Float, default=0.0)
    direction: Mapped[str] = mapped_column(String(30), default="Stable")
    model_name: Mapped[str] = mapped_column(String(120), nullable=False)
    mae: Mapped[float] = mapped_column(Float, default=0.0)
    rmse: Mapped[float] = mapped_column(Float, default=0.0)
    mape: Mapped[float] = mapped_column(Float, default=0.0)
    training_rows: Mapped[int] = mapped_column(Integer, default=0)
    test_rows: Mapped[int] = mapped_column(Integer, default=0)
    trained_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class PriceAlert(Base):
    __tablename__ = "price_alerts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    commodity: Mapped[str] = mapped_column(String(80), nullable=False)
    market: Mapped[str] = mapped_column(String(120), default="Any market", nullable=False)
    state: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    alert_type: Mapped[str] = mapped_column(String(30), nullable=False)
    # types: target_above | target_below | pct_increase | pct_decrease | nearby_opportunity | new_data
    threshold_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_triggered_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    last_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    triggered_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)


class FarmExpense(Base):
    __tablename__ = "farm_expenses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    farmer_crop_id: Mapped[int | None] = mapped_column(
        ForeignKey("farmer_crops.id", ondelete="SET NULL"), nullable=True
    )
    category: Mapped[str] = mapped_column(String(40), default="Other", nullable=False)
    description: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    expense_date: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
