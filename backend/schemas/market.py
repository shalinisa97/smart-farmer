from datetime import date
from typing import Literal

from pydantic import BaseModel, Field


class ExpenseIn(BaseModel):
    amount: float = Field(gt=0, le=100_000_000)
    category: str = Field("Other", max_length=40)
    description: str = Field("", max_length=200)
    expense_date: date | None = None
    farmer_crop_id: int | None = Field(None, gt=0)


class ProfitCalcIn(BaseModel):
    commodity: str
    variety: str | None = Field(None, max_length=120)
    market: str | None = Field(None, max_length=120)
    quantity_quintals: float | None = Field(None, ge=0, le=1_000_000)
    area_acres: float | None = Field(None, ge=0, le=100_000)
    yield_quintals_per_acre: float | None = Field(None, ge=0, le=100_000)
    price_mode: Literal["market", "forecast", "manual"] = "market"
    manual_price: float | None = Field(None, ge=0, le=10_000_000)
    forecast_horizon_days: int | None = Field(None, ge=1, le=30)
    cultivation_cost_total: float | None = Field(None, ge=0, le=1_000_000_000)
    farmer_crop_id: int | None = Field(None, gt=0)
    include_saved_expenses: bool | None = None
    transport_rate_per_quintal_per_km: float | None = Field(None, ge=0, le=1000)
    loading_cost_per_quintal: float | None = Field(None, ge=0, le=100_000)
    market_charge_pct: float | None = Field(None, ge=0, le=100)
    other_selling_cost: float | None = Field(None, ge=0, le=100_000_000)
    distance_km: float | None = Field(None, ge=0, le=10_000)
    latitude: float | None = Field(None, ge=-90, le=90)
    longitude: float | None = Field(None, ge=-180, le=180)


class SellingDecisionIn(BaseModel):
    commodity: str
    variety: str | None = Field(None, max_length=120)
    market: str | None = Field(None, max_length=120)
    quantity_quintals: float = Field(10.0, gt=0, le=1_000_000)
    forecast_horizon_days: int | None = Field(None, ge=1, le=30)
    urgency: Literal["flexible", "need_cash_now"] = "flexible"
    breakeven_price_per_quintal: float | None = Field(None, ge=0, le=10_000_000)
    latitude: float | None = Field(None, ge=-90, le=90)
    longitude: float | None = Field(None, ge=-180, le=180)


class AlertIn(BaseModel):
    commodity: str
    market: str | None = Field(None, max_length=120)
    state: str | None = Field(None, max_length=80)
    alert_type: Literal["target_above", "target_below", "pct_increase", "pct_decrease", "nearby_opportunity", "new_data"]
    threshold_value: float | None = Field(None, ge=0, le=10_000_000)
    all_states: bool | None = None


class AlertUpdateIn(BaseModel):
    threshold_value: float | None = Field(None, ge=0, le=10_000_000)
    active: bool | None = None
