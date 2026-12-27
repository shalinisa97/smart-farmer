"""Market Price Intelligence API: prices, history, forecast, comparison, arrivals, seasonal,
expenses, profit calculator, selling decision and price alerts."""
from datetime import date

from fastapi import APIRouter, HTTPException, Query, status

from backend.core.deps import CurrentUser, DbSession
from backend.routes.common import get_farm
from backend.schemas.market import AlertIn, AlertUpdateIn, ExpenseIn, ProfitCalcIn, SellingDecisionIn
from backend.services import alert_service, demo_market, forecast_service, market_service

router = APIRouter(prefix="/api/market", tags=["market"])


def _bad(exc: Exception) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


# ---------------------------------------------------------------------------------------------
# Reference data
# ---------------------------------------------------------------------------------------------
@router.get("/filters")
def filters(db: DbSession):
    data = market_service.get_filter_options(db)
    data["forecast"] = {
        "model_name": forecast_service.MODEL_NAME,
        "model_label": forecast_service.MODEL_LABEL,
        "default_horizon_days": forecast_service.DEFAULT_HORIZON,
        "max_horizon_days": forecast_service.MAX_HORIZON,
        "min_rows": forecast_service.MIN_ROWS,
        "disclaimer": forecast_service.DISCLAIMER,
    }
    data["selling_decision_note"] = (
        "Selling signals compare the current price with its recent trend, the statistical price forecast, stored arrivals "
        "and the harvest calendar. They are decision support, not a guaranteed price or a instruction to sell."
    )
    return data


@router.post("/sync")
def sync_market(db: DbSession, user: CurrentUser):
    from backend.core.config import settings

    if not settings.data_gov_enabled:
        return {
            "synced": False,
            "message": (
                "Live market ingestion is not configured on this server, so the clearly-labelled demonstration dataset "
                "continues to be used. Add DATA_GOV_API_KEY to backend secrets to ingest live AGMARKNET data."
            ),
            "status": demo_market.market_data_status(db),
            "result": None,
        }
    result = demo_market.sync_live_prices(db)
    return {
        "synced": bool(result.get("inserted")),
        "message": result.get("message") or f"Live sync finished: {result.get('inserted', 0)} new observations stored.",
        "status": demo_market.market_data_status(db),
        "result": result,
    }


# ---------------------------------------------------------------------------------------------
# Prices & charts
# ---------------------------------------------------------------------------------------------
@router.get("/current")
def current(
    db: DbSession,
    commodity: str | None = Query(None, max_length=80),
    variety: str | None = Query(None, max_length=100),
    market: str | None = Query(None, max_length=120),
    state: str | None = Query(None, max_length=80),
    district: str | None = Query(None, max_length=80),
    on_date: date | None = Query(None),
    limit: int = Query(500, ge=1, le=2000),
):
    try:
        return market_service.current_prices(
            db, commodity=commodity, variety=variety, market=market, state=state, district=district,
            on_date=on_date, limit=limit,
        )
    except ValueError as exc:
        raise _bad(exc)


@router.get("/history")
def history(
    db: DbSession,
    commodity: str = Query(..., min_length=1, max_length=80),
    variety: str | None = Query(None, max_length=100),
    market: str | None = Query(None, max_length=120),
    state: str | None = Query(None, max_length=80),
    district: str | None = Query(None, max_length=80),
    range: str = Query("30d", pattern="^(7d|15d|30d|3m|6m|1y|all|custom)$"),
    start: date | None = Query(None),
    end: date | None = Query(None),
):
    try:
        return market_service.price_history(
            db, commodity, variety=variety, market=market, state=state, district=district,
            range_key=range, start=start, end=end,
        )
    except ValueError as exc:
        raise _bad(exc)


@router.get("/forecast")
def forecast(
    db: DbSession,
    commodity: str = Query(..., min_length=1, max_length=80),
    variety: str | None = Query(None, max_length=100),
    market: str = Query(..., min_length=1, max_length=120),
    horizon: int = Query(forecast_service.DEFAULT_HORIZON, ge=1, le=forecast_service.MAX_HORIZON),
    persist: bool = Query(False, description="Store the forecast rows in price_predictions for the audit trail."),
    force: bool = Query(False, description="Ignore the in-memory forecast cache."),
):
    try:
        return forecast_service.get_forecast(db, commodity, variety or "", market, horizon=horizon, persist=persist, force=force)
    except ValueError as exc:
        raise _bad(exc)


@router.get("/compare")
def compare(
    db: DbSession,
    user: CurrentUser,
    commodity: str = Query(..., min_length=1, max_length=80),
    variety: str | None = Query(None, max_length=100),
    state: str | None = Query(None, max_length=80),
    district: str | None = Query(None, max_length=80),
    quantity_quintals: float = Query(10.0, gt=0, le=1_000_000),
    latitude: float | None = Query(None, ge=-90, le=90),
    longitude: float | None = Query(None, ge=-180, le=180),
    transport_rate: float | None = Query(None, ge=0, le=1000),
    loading_cost: float | None = Query(None, ge=0, le=100_000),
    market_charge_pct: float | None = Query(None, ge=0, le=100),
):
    farm = get_farm(db, user)
    origin = market_service.origin_with_override(farm, latitude, longitude, user.state)
    try:
        return market_service.compare_markets(
            db, commodity, variety=variety, state=state, district=district, quantity_quintals=quantity_quintals,
            origin=origin, transport_rate=transport_rate, loading_cost=loading_cost, market_charge_pct=market_charge_pct,
        )
    except ValueError as exc:
        raise _bad(exc)


@router.get("/arrivals")
def arrivals(
    db: DbSession,
    commodity: str = Query(..., min_length=1, max_length=80),
    variety: str | None = Query(None, max_length=100),
    market: str | None = Query(None, max_length=120),
    state: str | None = Query(None, max_length=80),
    range: str = Query("30d", pattern="^(30d|90d|6m|1y|all)$"),
):
    try:
        return market_service.arrivals_analysis(db, commodity, variety=variety, market=market, state=state, range_key=range)
    except ValueError as exc:
        raise _bad(exc)


@router.get("/seasonal")
def seasonal(
    db: DbSession,
    commodity: str = Query(..., min_length=1, max_length=80),
    variety: str | None = Query(None, max_length=100),
    market: str | None = Query(None, max_length=120),
    state: str | None = Query(None, max_length=80),
):
    try:
        return market_service.seasonal_analysis(db, commodity, variety=variety, market=market, state=state)
    except ValueError as exc:
        raise _bad(exc)


# ---------------------------------------------------------------------------------------------
# Expenses
# ---------------------------------------------------------------------------------------------
@router.get("/expenses")
def expenses(db: DbSession, user: CurrentUser, farmer_crop_id: int | None = Query(None, gt=0)):
    return market_service.list_expenses(db, user, farmer_crop_id=farmer_crop_id)


@router.post("/expenses", status_code=status.HTTP_201_CREATED)
def create_expense(payload: ExpenseIn, db: DbSession, user: CurrentUser):
    try:
        row = market_service.add_expense(db, user, payload.model_dump(exclude_none=True))
    except ValueError as exc:
        raise _bad(exc)
    return {
        "expense": {
            "id": row.id,
            "farmer_crop_id": row.farmer_crop_id,
            "category": row.category,
            "description": row.description,
            "amount": row.amount,
            "expense_date": row.expense_date.isoformat(),
        },
        "message": "Expense saved.",
    }


@router.delete("/expenses/{expense_id}")
def remove_expense(expense_id: int, db: DbSession, user: CurrentUser):
    if not market_service.delete_expense(db, user, expense_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found.")
    return {"message": "Expense deleted."}


# ---------------------------------------------------------------------------------------------
# Profit calculator & selling decision
# ---------------------------------------------------------------------------------------------
@router.post("/profit-calculator")
def profit(payload: ProfitCalcIn, db: DbSession, user: CurrentUser):
    farm = get_farm(db, user)
    try:
        return market_service.profit_calculator(db, user, farm, payload.model_dump(exclude_none=True))
    except ValueError as exc:
        raise _bad(exc)


@router.post("/selling-decision")
def selling(payload: SellingDecisionIn, db: DbSession, user: CurrentUser):
    farm = get_farm(db, user)
    try:
        return market_service.selling_decision(db, user, farm, payload.model_dump(exclude_none=True))
    except ValueError as exc:
        raise _bad(exc)


# ---------------------------------------------------------------------------------------------
# Alerts
# ---------------------------------------------------------------------------------------------
@router.get("/alerts")
def alerts(db: DbSession, user: CurrentUser):
    rows = alert_service.list_alerts(db, user)
    return {
        "alerts": [alert_service.serialize_alert(a) for a in rows],
        "alert_types": [{"key": k, "label": market_service.ALERT_TYPE_LABELS[k]} for k in alert_service.ALERT_TYPES],
        "delivery_note": "Alerts trigger in-app notifications only. SMS and WhatsApp are not sent in this build.",
    }


@router.post("/alerts", status_code=status.HTTP_201_CREATED)
def create_alert(payload: AlertIn, db: DbSession, user: CurrentUser):
    try:
        row = alert_service.create_alert(db, user, payload.model_dump())
    except ValueError as exc:
        raise _bad(exc)
    return {
        "alert": alert_service.serialize_alert(row),
        "message": f"Price alert created for {row.commodity}. It is checked whenever market prices or notifications refresh.",
    }


@router.patch("/alerts/{alert_id}")
def update_alert(alert_id: int, payload: AlertUpdateIn, db: DbSession, user: CurrentUser):
    try:
        row = alert_service.update_alert(db, user, alert_id, payload.model_dump(exclude_unset=True))
    except ValueError as exc:
        raise _bad(exc)
    return {"alert": alert_service.serialize_alert(row), "message": "Price alert updated."}


@router.delete("/alerts/{alert_id}")
def delete_alert(alert_id: int, db: DbSession, user: CurrentUser):
    if not alert_service.delete_alert(db, user, alert_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Price alert not found.")
    return {"message": "Price alert deleted."}


@router.post("/alerts/evaluate")
def evaluate_alerts(db: DbSession, user: CurrentUser):
    triggered = alert_service.evaluate_alerts(db, user)
    return {
        "triggered": triggered,
        "count": len(triggered),
        "message": (
            f"{len(triggered)} alert(s) matched the latest prices and were added to your notifications."
            if triggered
            else "No alert conditions matched the latest prices right now. Alerts stay active and are re-checked on refresh."
        ),
    }
