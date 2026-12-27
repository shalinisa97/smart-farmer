"""Market intelligence: prices, trends, history, multi-market comparison, arrivals,
seasonal analysis, profit calculator and the selling-decision assistant.

Everything here is calculation on stored observations (live data.gov.in rows when available,
otherwise the clearly-labelled demonstration dataset) plus user-entered costs. Nothing is a guarantee.
"""
from __future__ import annotations

import statistics
from collections import defaultdict
from datetime import date, datetime, timedelta

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.models import Farm, FarmExpense, FarmerCrop, MarketArrivals, MarketPrice, User
from backend.services import data_loader, forecast_service
from backend.services.market_common import (
    classify_change,
    haversine_km,
    month_name,
    pct_change,
    select_series,
)
from backend.utils.time import today_ist

RANGE_DAYS = {"7d": 7, "15d": 15, "30d": 30, "3m": 91, "6m": 183, "1y": 366}
ARRIVAL_RANGE_DAYS = {"30d": 30, "90d": 90, "6m": 183, "1y": 366, "all": None}
ALERT_TYPES = ("target_above", "target_below", "pct_increase", "pct_decrease", "nearby_opportunity", "new_data")
ALERT_TYPE_LABELS = {
    "target_above": "Price rises to or above a target",
    "target_below": "Price falls to or below a target",
    "pct_increase": "Single-day price increase of at least X%",
    "pct_decrease": "Single-day price decrease of at least X%",
    "nearby_opportunity": "A market offers at least X% above the average price",
    "new_data": "New price data arrives for this commodity",
}
MAX_HOLD_DAYS = {
    "tomato": 3,
    "onion": 30,
    "potato": 45,
    "chilli": 60,
    "rice": 90,
    "wheat": 90,
    "maize": 75,
    "chickpea": 90,
    "green_gram": 90,
    "groundnut": 75,
    "soybean": 75,
    "mustard": 90,
    "cotton": 120,
    "ragi": 90,
}
DISCLAIMER_NET = (
    "Net realization is an estimate using the modal price, straight-line distance and the transport, loading "
    "and market-charge assumptions shown. Actual mandi charges, weighing deductions, quality grading, "
    "road distance and the price you finally receive can differ. Verify locally before transporting produce."
)


# ---------------------------------------------------------------------------------------------
# Configuration helpers
# ---------------------------------------------------------------------------------------------
def commodity_config(commodity: str | None) -> dict | None:
    if not commodity:
        return None
    lookup = {}
    for c in data_loader.market_config()["commodities"]:
        lookup[c["name"].lower()] = c
        lookup[c["crop_slug"].lower()] = c
    return lookup.get(str(commodity).strip().lower())


def _require_commodity(commodity: str | None) -> dict:
    c = commodity_config(commodity)
    if not c:
        raise ValueError("Unknown commodity. Choose one of the commodities listed in the market module.")
    return c


def _default_variety(commodity: dict, variety: str | None) -> str:
    if variety:
        return variety
    return commodity["varieties"][0]["name"]


def _market_meta(name: str | None) -> dict | None:
    if not name:
        return None
    return data_loader.market_config()["markets"].get(name)


def _origin_from_farm(farm: Farm | None, fallback_state: str | None = None) -> dict | None:
    """Origin coordinates for distance calculations. Clearly reports its precision."""
    if farm and farm.latitude is not None and farm.longitude is not None:
        return {
            "lat": float(farm.latitude),
            "lon": float(farm.longitude),
            "label": f"{farm.village}, {farm.district}, {farm.state}",
            "precision": "farm_coordinates",
            "precision_note": "Distance is measured from the saved farm coordinates (straight-line).",
        }
    state_name = (farm.state if farm else None) or fallback_state
    region = data_loader.states_by_name().get(state_name or "")
    if region:
        place = f"{farm.district}, {farm.state}" if farm else region["name"]
        return {
            "lat": float(region["lat"]),
            "lon": float(region["lon"]),
            "label": f"{place} (state centroid used as origin)",
            "precision": "state_centroid",
            "precision_note": "Exact farm coordinates are not saved, so the state centroid is used as the origin. Distances are rough — save coordinates in Farm Profile for better estimates.",
        }
    return None


def origin_with_override(farm: Farm | None, lat: float | None = None, lon: float | None = None, fallback_state: str | None = None) -> dict | None:
    if lat is not None and lon is not None:
        return {
            "lat": float(lat),
            "lon": float(lon),
            "label": "Custom origin",
            "precision": "custom",
            "precision_note": "Distance is measured from the coordinates supplied in the request (straight-line).",
        }
    return _origin_from_farm(farm, fallback_state)


# ---------------------------------------------------------------------------------------------
# Price query helpers
# ---------------------------------------------------------------------------------------------
def _filtered_price_query(
    db: Session,
    commodity: str | None = None,
    variety: str | None = None,
    market: str | None = None,
    state: str | None = None,
    district: str | None = None,
    basis: str | None = None,
):
    q = db.query(MarketPrice)
    if commodity:
        q = q.filter(MarketPrice.commodity == commodity)
    if variety:
        q = q.filter(MarketPrice.variety == variety)
    if market:
        q = q.filter(MarketPrice.market == market)
    if state:
        q = q.filter(MarketPrice.state == state)
    if district:
        q = q.filter(MarketPrice.district == district)
    if basis == "live":
        q = q.filter(MarketPrice.is_demo.is_(False))
    elif basis == "demo":
        q = q.filter(MarketPrice.is_demo.is_(True))
    return q


def resolve_basis(
    db: Session,
    commodity: str | None = None,
    variety: str | None = None,
    market: str | None = None,
    state: str | None = None,
    district: str | None = None,
    lookback_days: int = 21,
) -> str:
    """Use live (data.gov.in) rows for a filter when recent live rows exist, else the demo dataset."""
    since = today_ist() - timedelta(days=lookback_days)
    exists = (
        _filtered_price_query(db, commodity, variety, market, state, district, "live")
        .with_entities(MarketPrice.id)
        .filter(MarketPrice.price_date >= since)
        .first()
    )
    return "live" if exists is not None else "demo"


def get_filter_options(db: Session) -> dict:
    from backend.services.demo_market import market_data_status

    cfg = data_loader.market_config()
    commodities = []
    # Varieties that only exist in ingested live data (e.g. "Other")
    live_var_rows = (
        db.query(MarketPrice.commodity, MarketPrice.variety)
        .filter(MarketPrice.is_demo.is_(False))
        .distinct()
        .all()
    )
    live_vars: dict[str, list[str]] = defaultdict(list)
    for c_name, v_name in live_var_rows:
        live_vars[c_name].append(v_name)

    for c in cfg["commodities"]:
        varieties = [v["name"] for v in c["varieties"]]
        for extra in live_vars.get(c["name"], []):
            if extra not in varieties:
                varieties.append(extra)
        commodities.append(
            {
                "name": c["name"],
                "slug": c["crop_slug"],
                "varieties": varieties,
                "default_variety": c["varieties"][0]["name"],
                "markets": c["markets"],
                "unit": "INR/quintal",
                "harvest_month": c["harvest_month"],
                "harvest_month_name": month_name(c["harvest_month"]),
            }
        )

    state_rows = (
        db.query(MarketPrice.state, MarketPrice.district, MarketPrice.market)
        .filter(MarketPrice.is_demo.is_(True))
        .distinct()
        .all()
    )
    states: dict[str, set[str]] = defaultdict(set)
    for state_name, district_name, _m in state_rows:
        states[state_name].add(district_name)
    states_out = [{"name": s, "districts": sorted(d)} for s, d in sorted(states.items())]

    markets = [
        {
            "name": name,
            "district": m["district"],
            "state": m["state"],
            "latitude": m["lat"],
            "longitude": m["lon"],
            "size": m["size"],
        }
        for name, m in sorted(cfg["markets"].items(), key=lambda kv: (kv[1]["state"], kv[0]))
    ]
    return {
        "commodities": commodities,
        "states": states_out,
        "markets": markets,
        "unit": "INR/quintal",
        "quantity_unit": "quintal (1 quintal = 100 kg)",
        "data_status": market_data_status(db),
        "assumptions": {
            "transport_rate_per_quintal_per_km": settings.default_transport_rate,
            "loading_cost_per_quintal": settings.default_loading_cost,
            "market_charge_pct": settings.default_market_charge_pct,
        },
        "thresholds": {
            "slight_pct": settings.price_slight_threshold_pct,
            "trend_pct": settings.price_trend_threshold_pct,
            "description": (
                f"Stable: change within ±{settings.price_slight_threshold_pct}%; "
                f"Slightly rising/falling: between ±{settings.price_slight_threshold_pct}% and ±{settings.price_trend_threshold_pct}%; "
                f"Rising/falling: ±{settings.price_trend_threshold_pct}% or more. A 'day' is the gap between the two most recent price dates."
            ),
        },
        "ranges": [
            {"key": "7d", "label": "7 days"},
            {"key": "15d", "label": "15 days"},
            {"key": "30d", "label": "30 days"},
            {"key": "3m", "label": "3 months"},
            {"key": "6m", "label": "6 months"},
            {"key": "1y", "label": "1 year"},
            {"key": "custom", "label": "Custom dates"},
        ],
        "alert_types": [{"key": k, "label": ALERT_TYPE_LABELS[k]} for k in ALERT_TYPES],
    }


# ---------------------------------------------------------------------------------------------
# Current prices
# ---------------------------------------------------------------------------------------------
def _price_row_dict(row: MarketPrice, prev: MarketPrice | None) -> dict:
    chg_abs = None
    chg_pct = None
    trend = classify_change(None)
    if prev is not None:
        chg_abs = round(row.modal_price - prev.modal_price, 2)
        chg_pct = pct_change(row.modal_price, prev.modal_price)
        trend = classify_change(chg_pct)
    return {
        "id": row.id,
        "commodity": row.commodity,
        "variety": row.variety,
        "market": row.market,
        "district": row.district,
        "state": row.state,
        "price_date": row.price_date.isoformat(),
        "min_price": row.min_price,
        "max_price": row.max_price,
        "modal_price": row.modal_price,
        "unit": row.unit,
        "source": row.source,
        "is_demo": row.is_demo,
        "prev_modal_price": prev.modal_price if prev is not None else None,
        "prev_price_date": prev.price_date.isoformat() if prev is not None else None,
        "change_abs": chg_abs,
        "change_pct": chg_pct,
        "trend": trend["label"],
        "trend_key": trend["key"],
        "tone": trend["tone"],
    }


def _recent_rows_by_series(
    db: Session,
    commodity: str | None,
    variety: str | None,
    market: str | None,
    state: str | None,
    district: str | None,
    basis: str,
    latest_date: date,
    lookback_days: int = 21,
) -> dict[tuple[str, str, str], list[MarketPrice]]:
    since = latest_date - timedelta(days=lookback_days)
    rows = (
        _filtered_price_query(db, commodity, variety, market, state, district, basis)
        .filter(MarketPrice.price_date >= since, MarketPrice.price_date <= latest_date)
        .order_by(MarketPrice.price_date.asc(), MarketPrice.id.asc())
        .all()
    )
    grouped: dict[tuple[str, str, str], list[MarketPrice]] = defaultdict(list)
    for r in rows:
        grouped[(r.commodity, r.variety, r.market)].append(r)
    return grouped


def current_prices(
    db: Session,
    commodity: str | None = None,
    variety: str | None = None,
    market: str | None = None,
    state: str | None = None,
    district: str | None = None,
    on_date: date | None = None,
    limit: int = 500,
) -> dict:
    basis = resolve_basis(db, commodity, variety, market, state, district)
    base_q = _filtered_price_query(db, commodity, variety, market, state, district, basis)
    date_q = base_q.with_entities(func.max(MarketPrice.price_date))
    if on_date is not None:
        date_q = date_q.filter(MarketPrice.price_date <= on_date)
    latest_raw = date_q.scalar()
    latest_date = date.fromisoformat(str(latest_raw)[:10]) if latest_raw else None

    out = {
        "filters": {
            "commodity": commodity,
            "variety": variety,
            "market": market,
            "state": state,
            "district": district,
            "on_date": on_date.isoformat() if on_date else None,
        },
        "basis": basis,
        "is_demo": basis == "demo",
        "price_date": None,
        "previous_date": None,
        "rows": [],
        "summary": None,
        "message": None,
        "freshness_note": None,
    }
    if latest_date is None:
        out["message"] = (
            "No price observations match these filters in the "
            + ("live" if basis == "live" else "demonstration")
            + " dataset. Try widening the filters."
        )
        return out

    grouped = _recent_rows_by_series(db, commodity, variety, market, state, district, basis, latest_date)
    current_rows: list[MarketPrice] = []
    prev_dates: set[date] = set()
    for series in grouped.values():
        latest = series[-1]
        if latest.price_date != latest_date:
            continue
        current_rows.append(latest)
        if len(series) >= 2:
            prev_dates.add(series[-2].price_date)

    # Prefer the most common previous observation date for the header (series normally share dates).
    prev_date = max(prev_dates) if prev_dates else None
    prev_map: dict[tuple[str, str, str], MarketPrice] = {}
    for key, series in grouped.items():
        if len(series) >= 2 and series[-1].price_date == latest_date:
            prev_map[key] = series[-2]

    current_rows.sort(key=lambda r: (r.state, r.market, r.commodity, r.variety))
    rows = [_price_row_dict(r, prev_map.get((r.commodity, r.variety, r.market))) for r in current_rows[: max(1, limit)]]
    out["rows"] = rows
    out["price_date"] = latest_date.isoformat()
    out["previous_date"] = prev_date.isoformat() if prev_date else None

    ups = [r["change_pct"] for r in rows if r["trend_key"] in ("rising", "slight_up")]
    downs = [r["change_pct"] for r in rows if r["trend_key"] in ("falling", "slight_down")]
    all_pct = [r["change_pct"] for r in rows if r["change_pct"] is not None]
    gainer = max((r for r in rows if r["change_pct"] is not None), key=lambda r: r["change_pct"], default=None)
    loser = min((r for r in rows if r["change_pct"] is not None), key=lambda r: r["change_pct"], default=None)
    out["summary"] = {
        "total": len(rows),
        "rising": len(ups),
        "falling": len(downs),
        "stable": sum(1 for r in rows if r["trend_key"] == "stable"),
        "no_prior_data": sum(1 for r in rows if r["change_pct"] is None),
        "average_change_pct": round(statistics.fmean(all_pct), 2) if all_pct else None,
        "max_gainer": {k: gainer[k] for k in ("commodity", "variety", "market", "modal_price", "change_pct")} if gainer else None,
        "max_loser": {k: loser[k] for k in ("commodity", "variety", "market", "modal_price", "change_pct")} if loser else None,
        "sources": sorted({r["source"] for r in rows}),
    }
    if basis == "live":
        lag = (today_ist() - latest_date).days
        out["freshness_note"] = (
            f"Showing live data.gov.in (AGMARKNET) observations from {latest_date.isoformat()}"
            + (f" — {lag} day(s) before today; mandi data is published with a lag." if lag > 0 else ".")
        )
    else:
        out["freshness_note"] = (
            "Showing the Smart Farmer demonstration dataset (simulated prices, not live mandi rates)."
        )
    return out


def price_snapshot_for_commodity(db: Session, commodity: str, variety: str | None = None, market: str | None = None) -> dict | None:
    """Compact latest-price snapshot used by the dashboard, chatbot and selling decision."""
    commodity_cfg = commodity_config(commodity)
    if not commodity_cfg:
        return None
    variety_name = _default_variety(commodity_cfg, variety)
    basis = resolve_basis(db, commodity_cfg["name"], variety_name, market)
    q = _filtered_price_query(db, commodity_cfg["name"], variety_name, market, basis=basis)
    if market is None:
        # keep to the default variety for a consistent snapshot
        pass
    latest_raw = q.with_entities(func.max(MarketPrice.price_date)).scalar()
    if not latest_raw:
        return None
    latest_date = date.fromisoformat(str(latest_raw)[:10])
    grouped = _recent_rows_by_series(db, commodity_cfg["name"], variety_name, market, None, None, basis, latest_date)
    rows = []
    for series in grouped.values():
        if series[-1].price_date != latest_date:
            continue
        prev = series[-2] if len(series) >= 2 else None
        rows.append(_price_row_dict(series[-1], prev))
    if not rows:
        return None
    avg = round(statistics.fmean(r["modal_price"] for r in rows), 1)
    changes = [r["change_pct"] for r in rows if r["change_pct"] is not None]
    avg_chg = round(statistics.fmean(changes), 2) if changes else None
    best = max(rows, key=lambda r: r["modal_price"])
    return {
        "commodity": commodity_cfg["name"],
        "variety": variety_name,
        "price_date": latest_date.isoformat(),
        "basis": basis,
        "is_demo": basis == "demo",
        "source": rows[0]["source"],
        "market": market,
        "markets_count": len(rows),
        "avg_modal_price": avg,
        "min_price": min(r["min_price"] for r in rows),
        "max_price": max(r["max_price"] for r in rows),
        "avg_change_pct": avg_chg,
        "trend": classify_change(avg_chg),
        "best_market": {"market": best["market"], "state": best["state"], "modal_price": best["modal_price"]},
        "markets": rows,
    }


# ---------------------------------------------------------------------------------------------
# Price history
# ---------------------------------------------------------------------------------------------
def price_history(
    db: Session,
    commodity: str,
    variety: str | None = None,
    market: str | None = None,
    state: str | None = None,
    district: str | None = None,
    range_key: str = "30d",
    start: date | None = None,
    end: date | None = None,
) -> dict:
    commodity_cfg = _require_commodity(commodity)
    cname = commodity_cfg["name"]
    basis = resolve_basis(db, cname, variety, market, state, district)
    base_q = _filtered_price_query(db, cname, variety, market, state, district, basis)
    latest_raw = base_q.with_entities(func.max(MarketPrice.price_date)).scalar()
    earliest_raw = base_q.with_entities(func.min(MarketPrice.price_date)).scalar()
    available = bool(latest_raw)
    latest_date = date.fromisoformat(str(latest_raw)[:10]) if latest_raw else None
    earliest_date = date.fromisoformat(str(earliest_raw)[:10]) if earliest_raw else None

    if range_key == "custom":
        if not start and not end:
            raise ValueError("Choose a start and/or end date for a custom range.")
        end_d = end or latest_date or today_ist()
        start_d = start or (end_d - timedelta(days=29))
        if start_d > end_d:
            raise ValueError("The custom range start date must be on or before the end date.")
    elif range_key == "all":
        start_d, end_d = earliest_date, latest_date
    else:
        days = RANGE_DAYS.get(range_key, 30)
        end_d = latest_date
        start_d = (latest_date - timedelta(days=days - 1)) if latest_date else None

    result = {
        "commodity": cname,
        "variety": variety,
        "market": market,
        "state": state,
        "district": district,
        "range": range_key if range_key != "custom" else "custom",
        "from": start_d.isoformat() if start_d else None,
        "to": end_d.isoformat() if end_d else None,
        "points": [],
        "summary": None,
        "basis": basis,
        "is_demo": basis == "demo",
        "sources": [],
        "aggregation_note": None,
        "coverage_note": None,
        "thresholds": {
            "slight_pct": settings.price_slight_threshold_pct,
            "trend_pct": settings.price_trend_threshold_pct,
        },
        "message": None,
    }
    if not available or not start_d or not end_d:
        result["message"] = "No price history matches these filters."
        return result

    rows = (
        base_q.filter(MarketPrice.price_date >= start_d, MarketPrice.price_date <= end_d)
        .order_by(MarketPrice.price_date.asc())
        .all()
    )
    if not rows:
        result["message"] = "No price observations fall inside this period for the selected filters."
        return result

    by_date: dict[date, list[MarketPrice]] = defaultdict(list)
    for r in rows:
        by_date[r.price_date].append(r)

    points = []
    for d in sorted(by_date):
        day_rows = by_date[d]
        modal = statistics.fmean(r.modal_price for r in day_rows)
        points.append(
            {
                "date": d.isoformat(),
                "modal_price": round(modal, 1),
                "min_price": round(min(r.min_price for r in day_rows), 1),
                "max_price": round(max(r.max_price for r in day_rows), 1),
                "markets": len({r.market for r in day_rows}),
            }
        )
    result["points"] = points
    result["sources"] = sorted({r.source for r in rows})

    aggregated_markets = market is None
    aggregated_varieties = variety is None
    if aggregated_markets and aggregated_varieties:
        result["aggregation_note"] = (
            "Daily average modal price across all tracked markets and varieties for this commodity "
            "(each market-variety observation is weighted equally). Select a variety and market for an exact series."
        )
    elif aggregated_markets:
        result["aggregation_note"] = "Daily average modal price across all tracked markets (each market is weighted equally). Select a market for an exact series."
    elif aggregated_varieties:
        result["aggregation_note"] = "Daily average modal price across all varieties of this commodity in the selected market."

    prices = [p["modal_price"] for p in points]
    daily_pcts = [pct_change(b["modal_price"], a["modal_price"]) for a, b in zip(points, points[1:])]
    daily_pcts = [x for x in daily_pcts if x is not None]
    period_chg_abs = round(prices[-1] - prices[0], 2)
    period_chg_pct = pct_change(prices[-1], prices[0])
    daily_chg_abs = round(prices[-1] - prices[-2], 2) if len(prices) >= 2 else None
    daily_chg_pct = pct_change(prices[-1], prices[-2]) if len(prices) >= 2 else None
    hi = max(points, key=lambda p: p["modal_price"])
    lo = min(points, key=lambda p: p["modal_price"])
    result["summary"] = {
        "points": len(points),
        "first_price": prices[0],
        "last_price": prices[-1],
        "period_change_abs": period_chg_abs,
        "period_change_pct": period_chg_pct,
        "period_trend": classify_change(period_chg_pct),
        "daily_change_abs": daily_chg_abs,
        "daily_change_pct": daily_chg_pct,
        "daily_trend": classify_change(daily_chg_pct),
        "high": {"price": hi["modal_price"], "date": hi["date"]},
        "low": {"price": lo["modal_price"], "date": lo["date"]},
        "average": round(statistics.fmean(prices), 1),
        "volatility_pct": round(statistics.pstdev(daily_pcts), 2) if len(daily_pcts) >= 2 else None,
    }
    if len(points) < 7 and range_key in ("30d", "3m", "6m", "1y", "all"):
        result["coverage_note"] = (
            f"Only {len(points)} day(s) of {basis} observations are available for this selection, so the chart is shorter than the requested range."
        )
    return result


# ---------------------------------------------------------------------------------------------
# Multi-market comparison & net realization
# ---------------------------------------------------------------------------------------------
def compare_markets(
    db: Session,
    commodity: str,
    variety: str | None = None,
    state: str | None = None,
    district: str | None = None,
    quantity_quintals: float = 10.0,
    origin: dict | None = None,
    transport_rate: float | None = None,
    loading_cost: float | None = None,
    market_charge_pct: float | None = None,
) -> dict:
    commodity_cfg = _require_commodity(commodity)
    cname = commodity_cfg["name"]
    quantity = float(quantity_quintals or 10.0)
    if quantity <= 0:
        raise ValueError("Quantity must be greater than zero.")
    rate = settings.default_transport_rate if transport_rate is None else float(transport_rate)
    loading = settings.default_loading_cost if loading_cost is None else float(loading_cost)
    charge_pct = settings.default_market_charge_pct if market_charge_pct is None else float(market_charge_pct)
    basis = resolve_basis(db, cname, variety)
    base_q = _filtered_price_query(db, cname, variety, None, state, district, basis)
    latest_raw = base_q.with_entities(func.max(MarketPrice.price_date)).scalar()
    result = {
        "commodity": cname,
        "variety": variety,
        "filters": {"state": state, "district": district},
        "price_date": None,
        "basis": basis,
        "is_demo": basis == "demo",
        "source": None,
        "origin": origin,
        "assumptions": {
            "quantity_quintals": quantity,
            "transport_rate_per_quintal_per_km": rate,
            "loading_cost_per_quintal": loading,
            "market_charge_pct": charge_pct,
            "distance_method": "straight-line (haversine) from origin to market coordinates",
        },
        "markets": [],
        "best_market": None,
        "message": None,
        "notes": [],
        "disclaimer": DISCLAIMER_NET,
    }
    if latest_raw is None:
        result["message"] = "No price observations match these filters."
        return result
    latest_date = date.fromisoformat(str(latest_raw)[:10])
    grouped = _recent_rows_by_series(db, cname, variety, None, state, district, basis, latest_date)
    markets_out = []
    for series in grouped.values():
        latest = series[-1]
        if latest.price_date != latest_date:
            continue
        prev = series[-2] if len(series) >= 2 else None
        row = _price_row_dict(latest, prev)
        coords = _market_meta(latest.market)
        distance = None
        if origin and coords:
            distance = haversine_km(origin["lat"], origin["lon"], coords["lat"], coords["lon"])
        gross = round(row["modal_price"] * quantity, 2)
        transport = round(distance * rate * quantity, 2) if distance is not None else None
        loading_total = round(loading * quantity, 2)
        market_charge = round(gross * charge_pct / 100.0, 2)
        deductions = round((transport or 0.0) + loading_total + market_charge, 2)
        net = round(gross - deductions, 2)
        markets_out.append(
            {
                "commodity": cname,
                "variety": row["variety"],
                "market": row["market"],
                "district": row["district"],
                "state": row["state"],
                "latitude": coords["lat"] if coords else None,
                "longitude": coords["lon"] if coords else None,
                "modal_price": row["modal_price"],
                "min_price": row["min_price"],
                "max_price": row["max_price"],
                "is_demo": row["is_demo"],
                "source": row["source"],
                "change_pct": row["change_pct"],
                "trend": row["trend"],
                "trend_key": row["trend_key"],
                "tone": row["tone"],
                "distance_km": distance,
                "gross_value": gross,
                "transport_cost": transport,
                "transport_included": transport is not None,
                "loading_cost": loading_total,
                "market_charge": market_charge,
                "total_deductions": deductions,
                "net_realization": net,
                "net_per_quintal": round(net / quantity, 2),
                "effective_price": round(net / quantity, 2),
                "net_vs_modal_pct": round((net / quantity - row["modal_price"]) / row["modal_price"] * 100.0, 2) if row["modal_price"] else None,
            }
        )

    markets_out.sort(key=lambda m: (-m["net_per_quintal"], m["market"]))
    for i, m in enumerate(markets_out, start=1):
        m["rank"] = i
    result["markets"] = markets_out
    result["price_date"] = latest_date.isoformat()
    result["source"] = markets_out[0]["source"] if markets_out else None
    if markets_out:
        best = markets_out[0]
        result["best_market"] = {
            "market": best["market"],
            "state": best["state"],
            "net_realization": best["net_realization"],
            "net_per_quintal": best["net_per_quintal"],
            "modal_price": best["modal_price"],
        }
        worst = markets_out[-1]
        result["spread_best_vs_worst_net"] = round(best["net_realization"] - worst["net_realization"], 2)
    if origin is None:
        result["notes"].append("No origin location is available, so distance and transport cost are not included. Save your farm location or pass latitude/longitude to include them.")
        result["notes"].append("Markets are therefore ranked by net realization before transport — nearest markets may not be the best once transport is added.")
    elif any(m["distance_km"] is None for m in markets_out):
        result["notes"].append("Distance is unknown for one or more markets, so transport cost is excluded for those rows.")
    result["notes"].append(
        "The same transport rate per quintal-km is applied to every market. In practice rates depend on road distance, load size and vehicle availability."
    )
    return result


# ---------------------------------------------------------------------------------------------
# Arrivals analysis
# ---------------------------------------------------------------------------------------------
def _pearson(xs: list[float], ys: list[float]) -> float | None:
    n = len(xs)
    if n < 3:
        return None
    mx, my = statistics.fmean(xs), statistics.fmean(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    den_x = sum((x - mx) ** 2 for x in xs) ** 0.5
    den_y = sum((y - my) ** 2 for y in ys) ** 0.5
    if den_x == 0 or den_y == 0:
        return None
    return round(num / (den_x * den_y), 2)


def arrivals_analysis(
    db: Session,
    commodity: str,
    variety: str | None = None,
    market: str | None = None,
    state: str | None = None,
    range_key: str = "30d",
) -> dict:
    commodity_cfg = _require_commodity(commodity)
    cname = commodity_cfg["name"]
    since_live = today_ist() - timedelta(days=21)

    q = db.query(MarketArrivals).filter(MarketArrivals.commodity == cname)
    if market:
        q = q.filter(MarketArrivals.market == market)
    if state:
        q = q.filter(MarketArrivals.state == state)
    has_recent_live = (
        q.filter(MarketArrivals.is_demo.is_(False), MarketArrivals.arrival_date >= since_live).first() is not None
    )
    basis = "live" if has_recent_live else "demo"
    q = q.filter(MarketArrivals.is_demo.is_(basis == "demo"))

    latest_raw = q.with_entities(func.max(MarketArrivals.arrival_date)).scalar()
    earliest_raw = q.with_entities(func.min(MarketArrivals.arrival_date)).scalar()
    result = {
        "commodity": cname,
        "market": market,
        "state": state,
        "scope": ("Market arrivals at " + market) if market else "Total arrivals across all tracked markets" + (f" in {state}" if state else ""),
        "range": range_key,
        "from": None,
        "to": None,
        "basis": basis,
        "is_demo": basis == "demo",
        "source": None,
        "series": [],
        "summary": None,
        "monthly_seasonal": [],
        "price_arrival": None,
        "message": None,
        "notes": [
            "Arrivals are quantities brought into the mandi (quintals). Heavier arrivals usually mean more supply and can soften prices, but demand, quality and season also matter."
        ],
    }
    if not latest_raw:
        result["message"] = "No arrival records are stored for this selection."
        return result
    latest_date = date.fromisoformat(str(latest_raw)[:10])
    earliest_date = date.fromisoformat(str(earliest_raw)[:10])
    days = ARRIVAL_RANGE_DAYS.get(range_key, 30)
    start_date = earliest_date if days is None else max(earliest_date, latest_date - timedelta(days=days - 1))

    rows = (
        q.filter(MarketArrivals.arrival_date >= start_date, MarketArrivals.arrival_date <= latest_date)
        .order_by(MarketArrivals.arrival_date.asc())
        .all()
    )
    if not rows:
        result["message"] = "No arrival records fall inside this period."
        return result
    by_date: dict[date, float] = defaultdict(float)
    for r in rows:
        by_date[r.arrival_date] += r.quantity_quintals
    series = [
        {"date": d.isoformat(), "quantity_quintals": round(by_date[d], 1)} for d in sorted(by_date)
    ]
    result["series"] = series
    result["from"] = start_date.isoformat()
    result["to"] = latest_date.isoformat()
    result["source"] = rows[0].source

    qty = [p["quantity_quintals"] for p in series]
    latest_q = qty[-1]
    prev_q = qty[-2] if len(qty) >= 2 else None
    last7 = qty[-7:]
    prev7 = qty[-14:-7]
    avg_recent = statistics.fmean(last7)
    avg_prev = statistics.fmean(prev7) if prev7 else None
    wow = pct_change(avg_recent, avg_prev) if avg_prev else None
    if wow is None:
        trend = {"key": "stable", "label": "Not enough history", "tone": "neutral"}
    elif wow >= 5:
        trend = {"key": "up", "label": "Arrivals rising", "tone": "up"}
    elif wow <= -5:
        trend = {"key": "down", "label": "Arrivals falling", "tone": "down"}
    else:
        trend = {"key": "stable", "label": "Arrivals steady", "tone": "neutral"}
    peak = max(series, key=lambda p: p["quantity_quintals"])
    low = min(series, key=lambda p: p["quantity_quintals"])
    result["summary"] = {
        "latest_quantity": latest_q,
        "previous_day_quantity": prev_q,
        "day_change_pct": pct_change(latest_q, prev_q),
        "period_total": round(sum(qty), 1),
        "period_average": round(statistics.fmean(qty), 1),
        "latest_vs_average_pct": pct_change(latest_q, statistics.fmean(qty)),
        "avg_last_7_days": round(avg_recent, 1),
        "avg_previous_7_days": round(avg_prev, 1) if avg_prev is not None else None,
        "week_over_week_pct": wow,
        "trend": trend,
        "peak": peak,
        "low": low,
    }

    # Monthly seasonality from ALL available history for the same filter
    all_daily: dict[date, float] = defaultdict(float)
    for r in q.all():
        all_daily[r.arrival_date] += r.quantity_quintals
    month_vals: dict[int, list[float]] = defaultdict(list)
    for d, val in all_daily.items():
        month_vals[d.month].append(val)
    overall_avg = statistics.fmean(all_daily.values()) if all_daily else 0.0
    monthly = []
    for m in range(1, 13):
        vals = month_vals.get(m, [])
        avg = round(statistics.fmean(vals), 1) if vals else None
        monthly.append(
            {
                "month": m,
                "month_name": month_name(m),
                "avg_arrivals": avg,
                "index": round(avg / overall_avg, 3) if avg is not None and overall_avg else None,
                "observations": len(vals),
            }
        )
    result["monthly_seasonal"] = monthly
    valid_months = [m for m in monthly if m["avg_arrivals"] is not None]
    if valid_months:
        result["peak_month"] = max(valid_months, key=lambda m: m["avg_arrivals"])
        result["lean_month"] = min(valid_months, key=lambda m: m["avg_arrivals"])

    # Price-arrival relationship over the last 90 days
    price_q = db.query(MarketPrice).filter(
        MarketPrice.commodity == cname,
        MarketPrice.is_demo.is_(basis == "demo"),
        MarketPrice.price_date >= latest_date - timedelta(days=89),
        MarketPrice.price_date <= latest_date,
    )
    if market:
        price_q = price_q.filter(MarketPrice.market == market)
    if variety:
        price_q = price_q.filter(MarketPrice.variety == variety)
    if state:
        price_q = price_q.filter(MarketPrice.state == state)
    p_by_date: dict[date, list[float]] = defaultdict(list)
    for r in price_q.all():
        p_by_date[r.price_date].append(r.modal_price)
    arr_q = (
        q.filter(MarketArrivals.arrival_date >= latest_date - timedelta(days=89), MarketArrivals.arrival_date <= latest_date)
        .all()
    )
    a_by_date: dict[date, float] = defaultdict(float)
    for r in arr_q:
        a_by_date[r.arrival_date] += r.quantity_quintals
    common = sorted(set(p_by_date) & set(a_by_date))
    xs = [a_by_date[d] for d in common]
    ys = [statistics.fmean(p_by_date[d]) for d in common]
    r_val = _pearson(xs, ys)
    if r_val is None:
        interp = "Not enough overlapping daily observations to measure a relationship."
    elif r_val <= -0.2:
        interp = "Higher arrivals have generally coincided with softer prices in the last 90 days."
    elif r_val >= 0.2:
        interp = "Arrivals and prices moved together over the last 90 days — unusual, and other factors (demand, festival buying, quality) were probably at play."
    else:
        interp = "No strong relationship between daily arrivals and price in the last 90 days."
    result["price_arrival"] = {
        "correlation": r_val,
        "common_days": len(common),
        "window_days": 90,
        "interpretation": interp,
        "note": "Pearson correlation between daily total arrivals and the daily average modal price. Correlation is not causation.",
    }
    return result


# ---------------------------------------------------------------------------------------------
# Seasonal analysis
# ---------------------------------------------------------------------------------------------
def seasonal_analysis(
    db: Session,
    commodity: str,
    variety: str | None = None,
    market: str | None = None,
    state: str | None = None,
) -> dict:
    commodity_cfg = _require_commodity(commodity)
    cname = commodity_cfg["name"]
    filter_basis = resolve_basis(db, cname, variety, market, state)
    live_count = (
        _filtered_price_query(db, cname, variety, market, state, None, "live").with_entities(func.count(MarketPrice.id)).scalar()
        or 0
    )
    basis = "live" if filter_basis == "live" and live_count >= 60 else "demo"
    rows = _filtered_price_query(db, cname, variety, market, state, None, basis).order_by(MarketPrice.price_date.asc()).all()
    result = {
        "commodity": cname,
        "variety": variety,
        "market": market,
        "state": state,
        "basis": basis,
        "is_demo": basis == "demo",
        "source": rows[0].source if rows else None,
        "years_covered": 0,
        "date_from": None,
        "date_to": None,
        "monthly": [],
        "summary": None,
        "notes": [],
        "disclaimer": (
            "Seasonal analysis summarises the historical price data available in this app for the selected filters "
            "(basis: " + ("live data.gov.in observations" if basis == "live" else "the simulated demonstration dataset") + "). "
            "It describes past averages, not a forecast or a guarantee of future prices."
        ),
        "message": None,
    }
    if not rows:
        result["message"] = "No price history is stored for this selection."
        return result
    if filter_basis == "live" and basis == "demo":
        result["notes"].append(
            f"Only {live_count} live observation(s) are available for this selection, which is too few for a stable seasonal average — the demonstration dataset is summarised instead."
        )
    daily_mean: dict[date, list[float]] = defaultdict(list)
    for r in rows:
        daily_mean[r.price_date].append(r.modal_price)
    daily = {d: statistics.fmean(v) for d, v in daily_mean.items()}
    month_vals: dict[int, list[float]] = defaultdict(list)
    for d, price in daily.items():
        month_vals[d.month].append(price)
    overall = statistics.fmean(daily.values())
    monthly = []
    for m in range(1, 13):
        vals = month_vals.get(m, [])
        avg = statistics.fmean(vals) if vals else None
        monthly.append(
            {
                "month": m,
                "month_name": month_name(m),
                "avg_modal_price": round(avg, 1) if avg is not None else None,
                "min_price": round(min(vals), 1) if vals else None,
                "max_price": round(max(vals), 1) if vals else None,
                "index": round(avg / overall, 3) if avg is not None and overall else None,
                "days": len(vals),
            }
        )
    result["monthly"] = monthly
    result["date_from"] = min(daily).isoformat()
    result["date_to"] = max(daily).isoformat()
    result["years_covered"] = len({d.year for d in daily})
    valid = [m for m in monthly if m["avg_modal_price"] is not None]
    best = max(valid, key=lambda m: m["avg_modal_price"])
    lean = min(valid, key=lambda m: m["avg_modal_price"])
    amplitude = round((best["avg_modal_price"] - lean["avg_modal_price"]) / lean["avg_modal_price"] * 100.0, 1) if lean["avg_modal_price"] else None
    current_m = today_ist().month
    current = next(m for m in monthly if m["month"] == current_m)
    harvest = int(commodity_cfg["harvest_month"])
    result["summary"] = {
        "annual_avg_price": round(overall, 1),
        "best_month": {"month": best["month"], "month_name": best["month_name"], "avg_modal_price": best["avg_modal_price"], "index": best["index"]},
        "lean_month": {"month": lean["month"], "month_name": lean["month_name"], "avg_modal_price": lean["avg_modal_price"], "index": lean["index"]},
        "amplitude_pct": amplitude,
        "harvest_month": harvest,
        "harvest_month_name": month_name(harvest),
        "current_month": current,
    }
    if current["index"] is not None:
        if current["index"] >= 1.03:
            level = "above"
        elif current["index"] <= 0.97:
            level = "below"
        else:
            level = "close to"
        result["summary"]["interpretation"] = (
            f"In {current['month_name']}, prices in this dataset have historically averaged "
            f"{abs((current['index'] - 1) * 100):.1f}% {level} the annual average "
            f"(index {current['index']:.2f}). Typical seasonal swing between the strongest and weakest month is about {amplitude:.1f}%."
            if amplitude is not None
            else f"In {current['month_name']}, prices have historically averaged near the annual average."
        )
    else:
        result["summary"]["interpretation"] = f"No historical observations are available for {current['month_name']} yet."
    result["notes"].append(
        f"The configured harvest month for {cname} is {month_name(harvest)}, which is when prices and arrivals are typically under pressure."
    )
    return result


# ---------------------------------------------------------------------------------------------
# Expenses
# ---------------------------------------------------------------------------------------------
def add_expense(db: Session, user: User, payload: dict) -> FarmExpense:
    amount = float(payload.get("amount") or 0)
    if amount <= 0:
        raise ValueError("Expense amount must be greater than zero.")
    farmer_crop_id = payload.get("farmer_crop_id")
    if farmer_crop_id is not None:
        owns = db.query(FarmerCrop).filter(FarmerCrop.id == farmer_crop_id, FarmerCrop.user_id == user.id).first()
        if not owns:
            raise ValueError("The selected crop was not found in your account.")
    exp = FarmExpense(
        user_id=user.id,
        farmer_crop_id=farmer_crop_id,
        category=(payload.get("category") or "Other")[:40],
        description=(payload.get("description") or "")[:200],
        amount=round(amount, 2),
        expense_date=payload.get("expense_date") or today_ist(),
    )
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return exp


def list_expenses(db: Session, user: User, farmer_crop_id: int | None = None) -> dict:
    q = db.query(FarmExpense).filter(FarmExpense.user_id == user.id)
    if farmer_crop_id is not None:
        q = q.filter(FarmExpense.farmer_crop_id == farmer_crop_id)
    rows = q.order_by(FarmExpense.expense_date.desc(), FarmExpense.id.desc()).all()
    by_cat: dict[str, float] = defaultdict(float)
    for r in rows:
        by_cat[r.category] += r.amount
    return {
        "expenses": [
            {
                "id": r.id,
                "farmer_crop_id": r.farmer_crop_id,
                "category": r.category,
                "description": r.description,
                "amount": r.amount,
                "expense_date": r.expense_date.isoformat(),
            }
            for r in rows
        ],
        "total": round(sum(r.amount for r in rows), 2),
        "count": len(rows),
        "by_category": [{"category": k, "amount": round(v, 2)} for k, v in sorted(by_cat.items(), key=lambda kv: -kv[1])],
    }


def delete_expense(db: Session, user: User, expense_id: int) -> bool:
    row = db.query(FarmExpense).filter(FarmExpense.id == expense_id, FarmExpense.user_id == user.id).first()
    if not row:
        return False
    db.delete(row)
    db.commit()
    return True


# ---------------------------------------------------------------------------------------------
# Profit calculator
# ---------------------------------------------------------------------------------------------
def _distance_for_market(origin: dict | None, market_name: str | None) -> tuple[float | None, str | None]:
    meta = _market_meta(market_name)
    if origin and meta:
        return haversine_km(origin["lat"], origin["lon"], meta["lat"], meta["lon"]), "straight-line (haversine) distance from origin to market"
    return None, None


def profit_calculator(db: Session, user: User, farm: Farm | None, payload: dict) -> dict:
    commodity_cfg = commodity_config(payload.get("commodity"))
    if not commodity_cfg:
        raise ValueError("Choose a commodity to calculate profit.")
    cname = commodity_cfg["name"]
    variety = payload.get("variety") or None
    market = payload.get("market") or None
    qty = payload.get("quantity_quintals")
    area_acres = payload.get("area_acres")
    yield_per_acre = payload.get("yield_quintals_per_acre")
    computed_from_yield = False
    if (qty is None or float(qty) <= 0) and area_acres and yield_per_acre:
        qty = float(area_acres) * float(yield_per_acre)
        computed_from_yield = True
    try:
        quantity = float(qty)
    except (TypeError, ValueError):
        raise ValueError("Enter the quantity to sell (quintals) — 1 quintal = 100 kg.")
    if quantity <= 0:
        raise ValueError("Quantity must be greater than zero.")

    warnings: list[str] = []
    mode = payload.get("price_mode") or "market"
    price_info: dict = {"mode": mode, "basis": None, "is_demo": None, "price_date": None, "source": None}
    if mode == "manual":
        try:
            price = float(payload.get("manual_price"))
        except (TypeError, ValueError):
            raise ValueError("Enter a manual price per quintal (₹).")
        if price <= 0:
            raise ValueError("Manual price must be greater than zero.")
        price_info.update({"label": "Your entered price", "manual_price": price})
    elif mode == "forecast":
        if not market:
            raise ValueError("Select a market to use the forecast price.")
        horizon = int(payload.get("forecast_horizon_days") or forecast_service.DEFAULT_HORIZON)
        horizon = max(1, min(forecast_service.MAX_HORIZON, horizon))
        fc = forecast_service.get_forecast(db, cname, _default_variety(commodity_cfg, variety), market, horizon=horizon, persist=False)
        if not fc["available"]:
            raise ValueError(f"Forecast price is not available: {fc['reason']}")
        point = fc["forecast"][-1]
        price = float(point["predicted_modal_price"])
        price_info.update(
            {
                "label": f"Model-estimated modal price on {point['target_date']} (day {point['horizon_day']} forecast)",
                "basis": fc["basis"],
                "is_demo": fc["is_demo"],
                "price_date": point["target_date"],
                "source": fc["source"],
                "forecast": {
                    "target_date": point["target_date"],
                    "horizon_day": point["horizon_day"],
                    "lower_bound": point["lower_bound"],
                    "upper_bound": point["upper_bound"],
                    "mape_pct": fc["model"]["mape_pct"],
                    "reliability": fc["summary"]["reliability"],
                    "last_actual_date": fc["last_actual_date"],
                    "last_actual_price": fc["last_actual_price"],
                },
            }
        )
        warnings.append("You are using a forecast price. Forecasts are estimates — test the result at lower prices in the sensitivity table.")
    else:
        if not market:
            raise ValueError("Select a market to use its current modal price, or choose 'Enter price manually'.")
        variety_name = _default_variety(commodity_cfg, variety)
        rows, basis = select_series(db, cname, variety_name, market, min_points=1)
        if not rows:
            raise ValueError(f"No stored price for {cname} ({variety_name}) at {market}. Choose another market or enter the price manually.")
        latest = rows[-1]
        price = float(latest.modal_price)
        price_info.update(
            {
                "label": f"Latest {basis} modal price at {market}",
                "basis": basis,
                "is_demo": basis == "demo",
                "price_date": latest.price_date.isoformat(),
                "source": latest.source,
                "commodity": cname,
                "variety": variety_name,
                "market": market,
            }
        )
        if basis == "demo":
            warnings.append("The price is from the demonstration dataset (simulated), not a live mandi rate.")

    # ---- cultivation cost ----
    expense_rows: list[FarmExpense] = []
    cultivation_cost: float | None = None
    if payload.get("cultivation_cost_total") is not None:
        cultivation_cost = float(payload["cultivation_cost_total"])
        cost_source = "Manually entered cultivation cost"
    else:
        exp_q = db.query(FarmExpense).filter(FarmExpense.user_id == user.id)
        if payload.get("farmer_crop_id"):
            crop_row = db.query(FarmerCrop).filter(FarmerCrop.id == payload["farmer_crop_id"], FarmerCrop.user_id == user.id).first()
            if not crop_row:
                raise ValueError("The selected crop was not found in your account.")
            exp_q = exp_q.filter(FarmExpense.farmer_crop_id == crop_row.id)
            cost_source = "Sum of your saved farm expenses for the selected crop"
            expense_rows = exp_q.all()
            cultivation_cost = round(sum(e.amount for e in expense_rows), 2)
        elif payload.get("include_saved_expenses"):
            expense_rows = exp_q.all()
            cultivation_cost = round(sum(e.amount for e in expense_rows), 2)
            cost_source = "Sum of all your saved farm expenses"
        else:
            cultivation_cost = 0.0
            cost_source = "No cultivation cost entered"
            warnings.append("No cultivation cost was included. Add your cost or pick saved expenses for a complete profit picture.")
    cultivation_cost = max(0.0, float(cultivation_cost or 0.0))

    # ---- selling costs ----
    transport_rate = settings.default_transport_rate if payload.get("transport_rate_per_quintal_per_km") is None else float(payload["transport_rate_per_quintal_per_km"])
    loading_rate = settings.default_loading_cost if payload.get("loading_cost_per_quintal") is None else float(payload["loading_cost_per_quintal"])
    charge_pct = settings.default_market_charge_pct if payload.get("market_charge_pct") is None else float(payload["market_charge_pct"])
    other_selling = float(payload.get("other_selling_cost") or 0.0)
    transport_rate = max(0.0, transport_rate)
    loading_rate = max(0.0, loading_rate)
    charge_pct = max(0.0, charge_pct)
    other_selling = max(0.0, other_selling)

    distance = payload.get("distance_km")
    distance_source = "Distance entered by you" if distance is not None else None
    if distance is None and market:
        origin = origin_with_override(farm, payload.get("latitude"), payload.get("longitude"), user.state)
        distance, distance_source = _distance_for_market(origin, market)
    transport_per_q = round(float(distance) * transport_rate, 2) if distance is not None else 0.0
    if distance is None:
        warnings.append("Distance to the market is not available, so transport cost is excluded. Enter the distance to include it.")

    gross = round(price * quantity, 2)
    transport_total = round(transport_per_q * quantity, 2)
    loading_total = round(loading_rate * quantity, 2)
    market_charge = round(gross * charge_pct / 100.0, 2)
    total_selling = round(transport_total + loading_total + market_charge + other_selling, 2)
    total_cost = round(cultivation_cost + total_selling, 2)
    net_realization = round(gross - total_selling, 2)
    profit = round(gross - total_cost, 2)
    per_q = lambda v: round(v / quantity, 2)  # noqa: E731

    def _scenario(p: float) -> dict:
        g = p * quantity
        selling = transport_per_q * quantity + loading_total + other_selling + g * charge_pct / 100.0
        pr = g - cultivation_cost - selling
        return {
            "price": round(p, 1),
            "gross": round(g, 2),
            "profit": round(pr, 2),
            "margin_pct": round(pr / g * 100.0, 2) if g else None,
        }

    sensitivity = []
    for pct in (-20, -10, -5, 0, 5, 10, 20):
        sc = _scenario(price * (1 + pct / 100.0))
        sc["change_pct"] = pct
        sensitivity.append(sc)

    area_val = float(area_acres) if area_acres not in (None, "") else None
    per_acre = None
    if area_val and area_val > 0:
        per_acre = {
            "area_acres": area_val,
            "profit_per_acre": round(profit / area_val, 2),
            "gross_per_acre": round(gross / area_val, 2),
            "cost_per_acre": round(total_cost / area_val, 2),
            "quantity_per_acre": round(quantity / area_val, 2),
        }

    breakeven = per_q(total_cost)
    return {
        "commodity": cname,
        "variety": variety or price_info.get("variety"),
        "market": market,
        "quantity_quintals": round(quantity, 2),
        "quantity_unit": "quintal (100 kg)",
        "quantity_estimated_from_yield": computed_from_yield,
        "price": {
            "used_price_per_quintal": round(price, 2),
            "unit": "INR/quintal",
            **price_info,
        },
        "breakdown": {
            "gross_revenue": gross,
            "cultivation_cost": round(cultivation_cost, 2),
            "cultivation_cost_source": cost_source,
            "saved_expenses_count": len(expense_rows),
            "transport_cost": transport_total,
            "transport_rate_per_quintal_per_km": transport_rate,
            "distance_km": round(float(distance), 1) if distance is not None else None,
            "distance_source": distance_source,
            "transport_per_quintal": transport_per_q,
            "loading_cost": loading_total,
            "loading_cost_per_quintal": loading_rate,
            "market_charge": market_charge,
            "market_charge_pct": charge_pct,
            "other_selling_cost": round(other_selling, 2),
            "total_selling_costs": total_selling,
            "total_cost": total_cost,
            "net_realization_after_selling": net_realization,
        },
        "results": {
            "net_revenue_per_quintal": per_q(net_realization),
            "total_cost_per_quintal": breakeven,
            "profit": profit,
            "profit_per_quintal": per_q(profit),
            "profit_is_negative": profit < 0,
            "margin_on_revenue_pct": round(profit / gross * 100.0, 2) if gross else None,
            "return_on_cost_pct": round(profit / total_cost * 100.0, 2) if total_cost else None,
            "breakeven_price_per_quintal": breakeven,
            "price_buffer_above_breakeven": round(price - breakeven, 2),
            "profit_at_forecast_lower_bound": None,
        },
        "per_acre": per_acre,
        "sensitivity": sensitivity,
        "assumptions": {
            "quantity_adjustable": True,
            "selling_costs_formula": "transport = distance_km × rate × quantity; loading = loading cost × quantity; market charge = gross × pct; profit = gross − cultivation cost − selling costs",
        },
        "warnings": warnings,
        "notes": [
            "1 quintal = 100 kg. Prices are per quintal.",
            "Use the sensitivity table to see how profit changes if the price you actually receive is lower or higher.",
        ],
        "disclaimer": (
            "This is a planning calculator based on the numbers you enter and, for market/forecast prices, the stored "
            "price data. It does not guarantee the price, yield or costs you will actually get."
        ),
    }


# ---------------------------------------------------------------------------------------------
# Selling decision assistant
# ---------------------------------------------------------------------------------------------
def selling_decision(db: Session, user: User, farm: Farm | None, payload: dict) -> dict:
    commodity_cfg = commodity_config(payload.get("commodity"))
    if not commodity_cfg:
        raise ValueError("Choose a commodity for the selling check.")
    cname = commodity_cfg["name"]
    slug = commodity_cfg["crop_slug"]
    variety = payload.get("variety") or _default_variety(commodity_cfg, None)
    market = payload.get("market")
    if not market:
        raise ValueError("Select the market where you plan to sell.")
    quantity = float(payload.get("quantity_quintals") or 10.0)
    if quantity <= 0:
        raise ValueError("Quantity must be greater than zero.")
    horizon = int(payload.get("forecast_horizon_days") or 14)
    horizon = max(7, min(forecast_service.MAX_HORIZON, horizon))
    urgency = payload.get("urgency") or "flexible"
    breakeven = payload.get("breakeven_price_per_quintal")
    if breakeven in ("", None):
        breakeven = None
    else:
        breakeven = float(breakeven)
    trend_thr = float(settings.price_trend_threshold_pct)

    rows, basis = select_series(db, cname, variety, market, min_points=30)
    if len(rows) < 30:
        raise ValueError(f"Not enough stored price history for {cname} ({variety}) at {market} to build a selling check (need at least 30 days).")
    prices = [float(r.modal_price) for r in rows]
    dates = [r.price_date for r in rows]
    current = prices[-1]
    prev = prices[-2]
    base_info = {
        "commodity": cname,
        "variety": variety,
        "market": market,
        "basis": basis,
        "is_demo": basis == "demo",
        "source": rows[-1].source,
        "price_date": dates[-1].isoformat(),
        "history_from": dates[0].isoformat(),
        "history_points": len(rows),
    }
    daily_chg_pct = pct_change(current, prev)
    daily_trend = classify_change(daily_chg_pct)
    chg_7d = pct_change(current, prices[-8])
    chg_30d = pct_change(current, prices[-31])
    avg_30 = statistics.fmean(prices[-30:])
    vs_avg30 = pct_change(current, avg_30)

    signals: list[dict] = []

    def add_signal(factor: str, signal: str, weight: float, detail: str, key: str):
        signals.append({"key": key, "factor": factor, "signal": signal, "weight": weight, "detail": detail})

    # 1. 7-day momentum
    if chg_7d >= trend_thr:
        add_signal("7-day price momentum", "hold", 1.0,
                   f"Modal price rose {chg_7d:+.2f}% over the last 7 days (now ₹{current:,.0f}/q). Momentum is upward; waiting may fetch more, but momentum can reverse.", "momentum_7d")
    elif chg_7d <= -trend_thr:
        add_signal("7-day price momentum", "sell", 1.0,
                   f"Modal price fell {chg_7d:+.2f}% over the last 7 days (now ₹{current:,.0f}/q). Downward momentum means waiting carries the risk of a lower price.", "momentum_7d")
    else:
        add_signal("7-day price momentum", "neutral", 1.0,
                   f"Modal price moved {chg_7d:+.2f}% over the last 7 days — inside the '{trend_thr:.1f}%' stable band, so momentum gives no clear direction.", "momentum_7d")

    # 2. 30-day momentum
    if chg_30d >= trend_thr * 2:
        add_signal("30-day price trend", "hold", 0.75,
                   f"Prices are up {chg_30d:+.2f}% over the last 30 days, showing a sustained upward trend.", "momentum_30d")
    elif chg_30d <= -trend_thr * 2:
        add_signal("30-day price trend", "sell", 0.75,
                   f"Prices are down {chg_30d:+.2f}% over the last 30 days, showing a sustained downward trend.", "momentum_30d")
    else:
        add_signal("30-day price trend", "neutral", 0.75,
                   f"Prices changed {chg_30d:+.2f}% over the last 30 days — no strong medium-term trend.", "momentum_30d")

    # 3. Forecast
    fc = forecast_service.get_forecast(db, cname, variety, market, horizon=horizon, persist=False)
    forecast_context: dict = {"available": False, "horizon_days": horizon}
    if fc["available"]:
        s = fc["summary"]
        fc_chg = s["expected_change_pct"]
        rel = s["reliability"]
        w = 1.25 if rel == "Moderate" else 0.75
        detail = (
            f"The {fc['model']['name']} model projects ₹{s['expected_price_end']:,.0f}/q in {horizon} days "
            f"({fc_chg:+.2f}%; 80% band ₹{s['interval_low_end']:,.0f}–₹{s['interval_high_end']:,.0f}). "
            f"Typical holdout error: MAPE {fc['model']['mape_pct']:.2f}% (reliability: {rel})."
        )
        if fc_chg >= trend_thr:
            add_signal(f"Price forecast (next {horizon} days)", "hold", w, detail, "forecast")
        elif fc_chg <= -trend_thr:
            add_signal(f"Price forecast (next {horizon} days)", "sell", w, detail, "forecast")
        else:
            add_signal(f"Price forecast (next {horizon} days)", "neutral", w, detail, "forecast")
        forecast_context = {
            "available": True,
            "horizon_days": horizon,
            "expected_price_end": s["expected_price_end"],
            "expected_change_pct": fc_chg,
            "interval_low_end": s["interval_low_end"],
            "interval_high_end": s["interval_high_end"],
            "direction": s["direction"],
            "reliability": rel,
            "mape_pct": fc["model"]["mape_pct"],
            "model_name": fc["model"]["name"],
            "basis": fc["basis"],
            "is_demo": fc["is_demo"],
            "last_actual_date": fc["last_actual_date"],
        }
    else:
        add_signal(f"Price forecast (next {horizon} days)", "neutral", 0.75,
                   f"Forecast is not available: {fc['reason']}", "forecast")

    # 4. Arrivals
    arr = arrivals_analysis(db, cname, variety=variety, market=market, range_key="30d")
    arrivals_context: dict = {"available": False}
    if arr.get("summary"):
        a_sum = arr["summary"]
        a_trend = a_sum["trend"]
        wo_w = a_sum.get("week_over_week_pct")
        arrivals_context = {
            "available": True,
            "scope": arr["scope"],
            "latest_quantity": a_sum["latest_quantity"],
            "avg_last_7_days": a_sum["avg_last_7_days"],
            "week_over_week_pct": wo_w,
            "trend": a_trend,
            "peak_month": arr.get("peak_month"),
            "lean_month": arr.get("lean_month"),
            "basis": arr["basis"],
            "is_demo": arr["is_demo"],
        }
        if wo_w is not None:
            if wo_w >= 5:
                add_signal("Market arrivals (week on week)", "sell", 1.0,
                           f"Arrivals at {market} averaged {wo_w:+.1f}% higher over the last 7 days than the previous 7 days. Rising supply often softens prices.", "arrivals")
            elif wo_w <= -5:
                add_signal("Market arrivals (week on week)", "hold", 1.0,
                           f"Arrivals at {market} averaged {abs(wo_w):.1f}% lower over the last 7 days than the previous 7 days. Leaner supply can support prices.", "arrivals")
            else:
                add_signal("Market arrivals (week on week)", "neutral", 1.0,
                           f"Arrivals at {market} were broadly steady (week-on-week change {wo_w:+.1f}%).", "arrivals")
        else:
            add_signal("Market arrivals (week on week)", "neutral", 1.0, "Not enough arrival history to compare this week with last week.", "arrivals")
    else:
        add_signal("Market arrivals (week on week)", "neutral", 1.0, "Arrival data is not available for this market.", "arrivals")

    # 5. Seasonality
    seasonal = seasonal_analysis(db, cname, variety=variety, market=market)
    seasonality_context: dict = {"available": False}
    if seasonal.get("summary"):
        cur = seasonal["summary"]["current_month"]
        seasonality_context = {
            "available": cur.get("index") is not None,
            "month": cur["month_name"],
            "index": cur["index"],
            "avg_modal_price": cur["avg_modal_price"],
            "basis": seasonal["basis"],
            "is_demo": seasonal["is_demo"],
            "best_month": seasonal["summary"]["best_month"],
            "lean_month": seasonal["summary"]["lean_month"],
        }
        if cur.get("index") is not None:
            idx = cur["index"]
            detail = (
                f"{cur['month_name']} prices at {market} have historically averaged {abs((idx - 1) * 100):.1f}% "
                f"{'above' if idx >= 1 else 'below'} the annual average (seasonal index {idx:.2f} on {seasonal['basis']} data)."
            )
            if idx >= 1.03:
                add_signal("Seasonal price pattern", "sell", 0.75, detail + " That is seasonally a comparatively strong month.", "seasonality")
            elif idx <= 0.97:
                add_signal("Seasonal price pattern", "hold", 0.75, detail + " That is seasonally a weaker month; prices have usually been better at other times of the year.", "seasonality")
            else:
                add_signal("Seasonal price pattern", "neutral", 0.75, detail + " This month is seasonally close to the annual average.", "seasonality")
        else:
            add_signal("Seasonal price pattern", "neutral", 0.75, "No historical data is available for this calendar month.", "seasonality")
    else:
        add_signal("Seasonal price pattern", "neutral", 0.75, "Seasonal history is not available for this selection.", "seasonality")

    # 6. Price relative to 30-day average
    if vs_avg30 is not None and vs_avg30 >= 2.0:
        add_signal("Price vs 30-day average", "sell", 0.5,
                   f"The current price is {vs_avg30:+.2f}% above the 30-day average of ₹{avg_30:,.0f}/q — comparatively high for this month.", "vs_avg30")
    elif vs_avg30 is not None and vs_avg30 <= -2.0:
        add_signal("Price vs 30-day average", "hold", 0.5,
                   f"The current price is {vs_avg30:+.2f}% below the 30-day average of ₹{avg_30:,.0f}/q — comparatively low for this month.", "vs_avg30")
    else:
        add_signal("Price vs 30-day average", "neutral", 0.5,
                   f"The current price is within 2% of the 30-day average (₹{avg_30:,.0f}/q).", "vs_avg30")

    # Score: + = evidence for selling now, - = evidence for holding
    score = 0.0
    for s in signals:
        if s["signal"] == "sell":
            score += s["weight"]
        elif s["signal"] == "hold":
            score -= s["weight"]
    aligned = [s for s in signals if s["signal"] != "neutral"]
    buy_weight = sum(s["weight"] for s in signals if s["signal"] == "sell")
    sell_weight = sum(s["weight"] for s in signals if s["signal"] == "hold")

    if score >= 1.5:
        stance = {
            "code": "lean_sell",
            "label": "Lean towards selling now",
            "summary": "Most signals point to selling rather than holding: momentum, supply or seasonality suggest the current price may not improve enough to justify the risk of waiting.",
        }
    elif score <= -1.5:
        stance = {
            "code": "lean_hold",
            "label": "Lean towards holding for now",
            "summary": "Most signals suggest the price may improve over the coming weeks. That is not certain — set a selling target and a stop-loss price, and check the market again in a few days.",
        }
    else:
        stance = {
            "code": "staggered",
            "label": "Mixed signals — consider selling in parts",
            "summary": "The signals conflict or are weak. Selling part of the produce now and keeping part for later spreads the risk of being wrong either way.",
        }

    max_hold = MAX_HOLD_DAYS.get(slug, 60)
    perishable = max_hold <= 45
    storage_note = (
        f"{cname} is perishable: with ordinary on-farm storage it should be sold within about {max_hold} days; "
        "spoilage and weight loss can wipe out any price gain from waiting. Cold storage changes this but adds cost."
        if perishable
        else f"{cname} can usually be stored for roughly {max_hold} days with proper drying and pest-safe storage. Check for moisture, insects and storage cost before holding."
    )
    warnings: list[str] = []
    perishability_override = False
    if perishable and stance["code"] == "lean_hold" and max_hold <= 14:
        stance = {
            "code": "staggered",
            "label": "Sell in parts over the next few days",
            "summary": (
                f"The market signals alone lean towards holding, but {cname} spoils quickly (about {max_hold} days of shelf life). "
                "The risk of spoilage outweighs a possible small price gain, so selling in lots over the next few days is safer."
            ),
        }
        perishability_override = True

    urgency_applied = False
    if urgency == "need_cash_now" and stance["code"] != "lean_sell":
        base_stance = dict(stance)
        stance = {
            "code": "sell_now",
            "label": "Sell now — your cash requirement takes priority",
            "summary": (
                f"You indicated you need cash now. Market signals alone would say: {base_stance['label'].lower()}. "
                "Meeting your cash need takes priority; if you can, compare nearby markets and sell only what you must now."
            ),
        }
        urgency_applied = True
    elif urgency == "need_cash_now":
        urgency_applied = True

    # Selling costs & net realization at the planned market
    origin = origin_with_override(farm, payload.get("latitude"), payload.get("longitude"), user.state)
    distance, _ = _distance_for_market(origin, market)
    transport_per_q = round(distance * settings.default_transport_rate, 2) if distance is not None else 0.0
    loading_per_q = settings.default_loading_cost
    charge_per_q = round(current * settings.default_market_charge_pct / 100.0, 2)
    net_per_q = round(current - transport_per_q - loading_per_q - charge_per_q, 2)
    net_proceeds = round(net_per_q * quantity, 2)
    if distance is None:
        warnings.append("Distance to the market is not available, so transport cost is excluded from the net realization estimate.")

    breakeven_context = None
    if breakeven is not None and breakeven > 0:
        diff = round(net_per_q - breakeven, 2)
        breakeven_context = {
            "breakeven_price_per_quintal": round(breakeven, 2),
            "estimated_net_realization_per_quintal": net_per_q,
            "difference_per_quintal": diff,
            "estimated_profit_on_quantity": round(diff * quantity, 2),
            "above_breakeven": diff >= 0,
        }
        if diff < 0:
            add_signal(
                "Your breakeven price", "neutral", 0.0,
                f"Estimated net realization at {market} (₹{net_per_q:,.0f}/q after selling costs) is ₹{abs(diff):,.0f}/q below your breakeven of ₹{breakeven:,.0f}/q. Selling now would lock in a loss of about ₹{abs(diff) * quantity:,.0f} on {quantity:g} quintal(s). "
                "Consider whether holding (with storage cost and spoilage risk) or another market could reduce the loss, and whether you must sell now.",
                "breakeven",
            )
            warnings.append("At the current price and estimated selling costs, selling all of this quantity now would be below your breakeven cost.")
        else:
            add_signal(
                "Your breakeven price", "neutral", 0.0,
                f"Estimated net realization at {market} (₹{net_per_q:,.0f}/q after selling costs) is ₹{diff:,.0f}/q above your breakeven of ₹{breakeven:,.0f}/q — about ₹{diff * quantity:,.0f} profit on {quantity:g} quintal(s) at today's price.",
                "breakeven",
            )

    non_neutral_weight = sum(s["weight"] for s in aligned if s["weight"] > 0)
    if fc["available"] and fc["summary"]["reliability"] == "Moderate" and non_neutral_weight >= 2.5:
        confidence = "Moderate"
        confidence_note = "Several weighted signals agree and the price forecast has a moderate holdout error. Confidence is never high because prices can change suddenly."
    elif non_neutral_weight >= 1.5:
        confidence = "Low–Moderate"
        confidence_note = "Some signals agree, but the evidence is mixed or based on a less reliable forecast."
    else:
        confidence = "Low"
        confidence_note = "Too few signals point clearly in one direction."

    next_steps = []
    if stance["code"] in ("lean_sell", "sell_now"):
        next_steps = [
            f"Check today's prices at 2–3 nearby markets using Market Comparison — net realization after transport is what matters.",
            "Sort and clean the produce to get the best grade and price; bring moisture within the mandi's accepted limit.",
            "Set a minimum acceptable price before you reach the mandi and be ready to walk away or switch markets.",
            "If you are unsure, sell in two lots a few days apart rather than all at once.",
        ]
    elif stance["code"] == "lean_hold":
        next_steps = [
            f"Set a target price and a stop price. Re-check the price and arrivals every 2–3 days; sell if the price falls below your stop price.",
            "Confirm your storage is dry, insect-safe and has enough capacity; include storage cost and weight loss in your decision.",
            "Check whether another nearby market already pays more today (Market Comparison).",
            "Remember that arrivals usually rise and prices soften around the harvest season.",
        ]
    else:
        next_steps = [
            "Sell 1/3 to 1/2 of the quantity now at the current price to lock in part of the value.",
            "Keep the rest only if you have safe storage and can check prices every few days.",
            "Compare nearby markets after deducting transport and market charges before deciding where to sell.",
        ]
    if urgency_applied:
        next_steps.insert(0, "Because you need cash now, plan a staggered sale over a few days if possible instead of selling everything in a single distress sale.")

    return {
        "commodity": cname,
        "variety": variety,
        "market": market,
        "quantity_quintals": quantity,
        "urgency": urgency,
        "action": {**stance, "confidence": confidence, "confidence_note": confidence_note},
        "score": round(score, 2),
        "score_scale": {
            "max_possible": round(sum(s["weight"] for s in signals), 2),
            "sell_weight": round(buy_weight, 2),
            "hold_weight": round(sell_weight, 2),
            "thresholds": "score ≥ +1.5 → lean towards selling; score ≤ −1.5 → lean towards holding; otherwise staggered",
        },
        "signals": signals,
        "market_context": {
            **base_info,
            "modal_price": current,
            "previous_price": prev,
            "daily_change_abs": round(current - prev, 2),
            "daily_change_pct": daily_chg_pct,
            "daily_trend": daily_trend,
            "change_7d_pct": chg_7d,
            "change_30d_pct": chg_30d,
            "avg_30d_price": round(avg_30, 1),
            "vs_30d_avg_pct": vs_avg30,
            "unit": "INR/quintal",
        },
        "forecast_context": forecast_context,
        "arrivals_context": arrivals_context,
        "seasonality_context": seasonality_context,
        "net_realization": {
            "price_per_quintal": current,
            "distance_km": distance,
            "transport_per_quintal": transport_per_q,
            "loading_per_quintal": loading_per_q,
            "market_charge_per_quintal": charge_per_q,
            "net_per_quintal": net_per_q,
            "quantity_quintals": quantity,
            "estimated_net_proceeds": net_proceeds,
            "assumptions": "transport rate, loading cost and market charge % from configuration",
        },
        "breakeven": breakeven_context,
        "storage": {"max_hold_days": max_hold, "perishable": perishable, "note": storage_note, "perishability_override": perishability_override},
        "next_steps": next_steps,
        "warnings": warnings,
        "disclaimer": (
            "This selling check is decision support built from stored price data, the arrival and seasonal patterns in "
            "the dataset and standard assumptions. It is not financial or market advice and does not guarantee the price "
            "you will get. Always verify current mandi rates, quality requirements and local demand before selling."
        ),
    }
