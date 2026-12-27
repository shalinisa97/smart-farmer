"""Deterministic, clearly-labelled demonstration market dataset + data.gov.in ingestion.

Nothing generated here is real market data. Every row written by the demo generator has
`is_demo=True` and the source label "Smart Farmer demonstration dataset (simulated)".
When a data.gov.in API key is configured, `sync_live_prices` ingests real AGMARKNET rows
(`is_demo=False`, source "data.gov.in (AGMARKNET)") which the market service prefers
whenever they are available for the requested filter.
"""
from __future__ import annotations

import hashlib
import math
import random
from datetime import date, timedelta

import httpx
from sqlalchemy import func, insert
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.models import MarketArrivals, MarketPrice
from backend.services import data_loader
from backend.utils.time import today_ist, utcnow

LIVE_SOURCE = "data.gov.in (AGMARKNET)"
DATA_GOV_URL = "https://api.data.gov.in/resource/{resource_id}"
CHUNK = 4000


# ---------------------------------------------------------------------------------------------
# Deterministic simulation helpers
# ---------------------------------------------------------------------------------------------
def _series_rng(commodity: str, variety: str, market: str) -> random.Random:
    digest = hashlib.sha256(f"smart-farmer-demo-v1|{commodity}|{variety}|{market}".encode()).hexdigest()
    return random.Random(int(digest[:16], 16))


def _month_frac(d: date) -> float:
    return (d.month - 1) + (d.day - 1) / 30.44


def generate_price_series(
    commodity: dict, variety: dict, market_name: str, market: dict, start: date, end: date
) -> list[dict]:
    """Simulate a daily modal/min/max price path for one commodity-variety-market series.

    Components (all illustrative assumptions, not estimated from real mandi data):
      * gentle annual trend back-calculated from the base price at the end of the window
      * seasonal cycle, lowest around the harvest month and highest ~6 months later
      * festival-month demand bumps
      * persistent market premium (larger markets trade at a small premium) + variety factor
      * mean-reverting daily noise + occasional weather/policy-style shocks that decay
      * within-day min/max spread around the modal price
    """
    rng = _series_rng(commodity["name"], variety["name"], market_name)
    base = float(commodity["base_price"])
    depth = float(commodity.get("seasonal_depth", 0.05))
    trend = float(commodity.get("annual_trend", 0.03))
    vol = float(commodity.get("volatility", 0.006))
    floor_f = float(commodity.get("floor", 0.7))
    cap_f = float(commodity.get("cap", 1.5))
    spread = float(commodity.get("spread", 0.05))
    harvest_month = int(commodity.get("harvest_month", 11))
    bumps = commodity.get("festival_bumps") or {}
    var_factor = float(variety.get("factor", 1.0))
    market_factor = 0.93 + 0.09 * float(market.get("size", 1.0)) + rng.uniform(-0.035, 0.035)
    shock_prob = max(0.002, min(0.02, vol * 0.9))
    shock_scale = 0.6 + 16.0 * vol  # more volatile commodities see larger spikes

    noise = 0.0
    shock = 0.0
    rows: list[dict] = []
    n_days = (end - start).days
    for i in range(n_days + 1):
        d = start + timedelta(days=i)
        years_from_end = -(n_days - i) / 365.25
        trend_factor = (1.0 + trend) ** years_from_end
        mf = _month_frac(d)
        seasonal = 1.0 + depth * math.cos(2.0 * math.pi * (mf - harvest_month - 6.0) / 12.0)
        festival = float(bumps.get(str(d.month), 1.0))

        noise = 0.92 * noise + rng.gauss(0.0, vol)
        shock *= 0.86
        if rng.random() < shock_prob:
            sign = 1.0 if rng.random() < 0.45 else -1.0
            shock += sign * rng.uniform(0.06, 0.26) * shock_scale * 0.5

        factor = trend_factor * seasonal * market_factor * var_factor * festival * math.exp(noise + shock)
        factor = max(floor_f, min(cap_f, factor))
        modal = int(round(base * factor))
        modal = max(modal, 1)

        half = spread * 0.5 * rng.uniform(0.8, 1.2)
        min_p = int(round(modal * (1.0 - half * rng.uniform(0.8, 1.1))))
        max_p = int(round(modal * (1.0 + half * rng.uniform(0.8, 1.1))))
        min_p = max(1, min(min_p, modal))
        max_p = max(max_p, modal)

        rows.append(
            {
                "commodity": commodity["name"],
                "variety": variety["name"],
                "market": market_name,
                "district": market.get("district", ""),
                "state": market.get("state", ""),
                "price_date": d,
                "min_price": float(min_p),
                "max_price": float(max_p),
                "modal_price": float(modal),
                "unit": "INR/quintal",
                "source": settings.demo_market_source,
                "is_demo": True,
            }
        )
    return rows


def generate_arrivals_series(commodity: dict, market_name: str, market: dict, start: date, end: date) -> list[dict]:
    """Simulate daily market arrivals (quintals). Arrivals peak around the harvest month."""
    rng = _series_rng(f"arrivals|{commodity['name']}", "All", market_name)
    base = float(commodity.get("arrival_base", 3000)) * (0.5 + 0.45 * float(market.get("size", 1.0)))
    base *= rng.uniform(0.9, 1.1)
    boost = float(commodity.get("arrival_boost", 0.55))
    harvest_month = int(commodity.get("harvest_month", 11))
    noise = 0.0
    rows: list[dict] = []
    n_days = (end - start).days
    for i in range(n_days + 1):
        d = start + timedelta(days=i)
        seasonal = 1.0 + boost * math.cos(2.0 * math.pi * (_month_frac(d) - harvest_month) / 12.0)
        seasonal = max(0.15, seasonal)
        noise = 0.82 * noise + rng.gauss(0.0, 0.08)
        dow = 1.0
        if d.weekday() == 6:
            dow = 0.55
        elif d.weekday() == 5:
            dow = 0.8
        qty = base * seasonal * dow * math.exp(noise)
        rows.append(
            {
                "commodity": commodity["name"],
                "variety": "All",
                "market": market_name,
                "district": market.get("district", ""),
                "state": market.get("state", ""),
                "arrival_date": d,
                "quantity_quintals": float(round(max(10.0, qty), 1)),
                "unit": "quintals",
                "source": settings.demo_market_source,
                "is_demo": True,
            }
        )
    return rows


def _bulk_insert(db: Session, model, rows: list[dict]) -> int:
    now = utcnow()
    for i in range(0, len(rows), CHUNK):
        chunk = [{**r, "fetched_at": now} for r in rows[i : i + CHUNK]]
        db.execute(insert(model), chunk)
    return len(rows)


def _as_date(value) -> date | None:
    if value is None:
        return None
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


# ---------------------------------------------------------------------------------------------
# Demo dataset maintenance
# ---------------------------------------------------------------------------------------------
def ensure_market_demo(db: Session, today: date | None = None, reset: bool = False) -> dict:
    """Seed the demo dataset if missing and extend it to today when the app runs on later days."""
    today = today or today_ist()
    cfg = data_loader.market_config()
    markets: dict = cfg["markets"]
    commodities: list[dict] = cfg["commodities"]
    stats = {"prices_inserted": 0, "arrivals_inserted": 0, "price_series": 0, "arrival_series": 0, "extended_from": None}

    if reset:
        db.query(MarketPrice).filter(MarketPrice.is_demo.is_(True)).delete(synchronize_session=False)
        db.query(MarketArrivals).filter(MarketArrivals.is_demo.is_(True)).delete(synchronize_session=False)
        db.commit()

    # ---- prices -----------------------------------------------------------------------------
    max_price = _as_date(db.query(func.max(MarketPrice.price_date)).filter(MarketPrice.is_demo.is_(True)).scalar())
    if max_price is None:
        p_start, p_end = today - timedelta(days=max(30, settings.market_demo_days) - 1), today
    elif max_price < today:
        p_start, p_end = max_price + timedelta(days=1), today
    else:
        p_start = p_end = None  # type: ignore[assignment]

    if p_start and p_end and p_start <= p_end:
        stats["extended_from"] = p_start.isoformat()
        rows: list[dict] = []
        for c in commodities:
            for v in c["varieties"]:
                for m_name in c["markets"]:
                    market = markets.get(m_name)
                    if not market:
                        continue
                    rows.extend(generate_price_series(c, v, m_name, market, p_start, p_end))
                    stats["price_series"] += 1
        stats["prices_inserted"] = _bulk_insert(db, MarketPrice, rows)
        db.commit()

    # ---- arrivals ---------------------------------------------------------------------------
    max_arr = _as_date(
        db.query(func.max(MarketArrivals.arrival_date)).filter(MarketArrivals.is_demo.is_(True)).scalar()
    )
    if max_arr is None:
        a_start, a_end = today - timedelta(days=max(30, settings.market_demo_days) - 1), today
    elif max_arr < today:
        a_start, a_end = max_arr + timedelta(days=1), today
    else:
        a_start = a_end = None  # type: ignore[assignment]

    if a_start and a_end and a_start <= a_end:
        a_rows: list[dict] = []
        for c in commodities:
            for m_name in c["markets"]:
                market = markets.get(m_name)
                if not market:
                    continue
                a_rows.extend(generate_arrivals_series(c, m_name, market, a_start, a_end))
                stats["arrival_series"] += 1
        stats["arrivals_inserted"] = _bulk_insert(db, MarketArrivals, a_rows)
        db.commit()

    return stats


# ---------------------------------------------------------------------------------------------
# Live ingestion: data.gov.in / AGMARKNET
# ---------------------------------------------------------------------------------------------
def _parse_live_date(value) -> date | None:
    if not value:
        return None
    text = str(value).strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d/%m/%y"):
        try:
            from datetime import datetime as _dt

            return _dt.strptime(text[:10], fmt).date()
        except ValueError:
            continue
    return None


def _to_float(v) -> float | None:
    try:
        f = float(str(v).replace(",", "").strip())
        return f if f > 0 else None
    except (TypeError, ValueError):
        return None


def _commodity_lookup() -> dict[str, dict]:
    lookup: dict[str, dict] = {}
    for c in data_loader.market_config()["commodities"]:
        for name in [c["name"], *c.get("source_names", [])]:
            lookup[name.strip().lower()] = c
    return lookup


def _market_lookup() -> tuple[dict[str, str], dict[tuple[str, str], str]]:
    by_name: dict[str, str] = {}
    by_district: dict[tuple[str, str], str] = {}
    for name, m in data_loader.market_config()["markets"].items():
        by_name[name.strip().lower()] = name
        by_district[(m["district"].strip().lower(), m["state"].strip().lower())] = name
    return by_name, by_district


def _match_variety(commodity: dict, raw: str) -> str:
    text = (raw or "").strip().lower()
    names = [v["name"] for v in commodity["varieties"]]
    for n in names:
        if text == n.lower():
            return n
    for n in names:
        if n.lower() in text or text in n.lower():
            return n
    if len(names) == 1:
        return names[0]
    return "Other"


def sync_live_prices(db: Session, max_records: int = 5000, timeout: float | None = None) -> dict:
    """Fetch the latest AGMARKNET price records from data.gov.in and store matching rows.

    Requires DATA_GOV_API_KEY. Returns a stats dict; never raises for network/API problems.
    """
    base = {"ok": False, "source": LIVE_SOURCE, "fetched": 0, "inserted": 0, "skipped": 0, "message": ""}
    if not settings.data_gov_enabled:
        base["message"] = "Live market data is not configured (set DATA_GOV_API_KEY in the backend .env)."
        return base

    commodity_lookup = _commodity_lookup()
    market_by_name, market_by_district = _market_lookup()
    url = DATA_GOV_URL.format(resource_id=settings.data_gov_resource_id)
    limit = 1000
    records: list[dict] = []
    try:
        with httpx.Client(timeout=timeout or settings.data_gov_timeout_seconds) as client:
            offset = 0
            while len(records) < max_records:
                params = {
                    "api-key": settings.data_gov_api_key,
                    "format": "json",
                    "limit": limit,
                    "offset": offset,
                }
                resp = client.get(url, params=params)
                resp.raise_for_status()
                payload = resp.json()
                batch = payload.get("records") or []
                records.extend(batch)
                total = int(payload.get("total") or 0)
                offset += limit
                if not batch or offset >= total or len(batch) < limit:
                    break
    except Exception as exc:  # network / auth / malformed response
        base["message"] = f"Could not fetch live data from data.gov.in: {exc.__class__.__name__}."
        return base

    rows: list[dict] = []
    skipped = 0
    for rec in records:
        commodity = commodity_lookup.get(str(rec.get("commodity", "")).strip().lower())
        if not commodity:
            skipped += 1
            continue
        market_name = market_by_name.get(str(rec.get("market", "")).strip().lower())
        if not market_name:
            key = (str(rec.get("district", "")).strip().lower(), str(rec.get("state", "")).strip().lower())
            market_name = market_by_district.get(key)
        if not market_name:
            skipped += 1
            continue
        price_date = _parse_live_date(rec.get("arrival_date"))
        modal = _to_float(rec.get("modal_price"))
        if not price_date or modal is None:
            skipped += 1
            continue
        min_p = _to_float(rec.get("min_price")) or modal
        max_p = _to_float(rec.get("max_price")) or modal
        market = data_loader.market_config()["markets"][market_name]
        rows.append(
            {
                "commodity": commodity["name"],
                "variety": _match_variety(commodity, str(rec.get("variety", ""))),
                "market": market_name,
                "district": market["district"],
                "state": market["state"],
                "price_date": price_date,
                "min_price": min(min_p, modal),
                "max_price": max(max_p, modal),
                "modal_price": modal,
                "unit": "INR/quintal",
                "source": LIVE_SOURCE,
                "is_demo": False,
                "fetched_at": utcnow(),
            }
        )

    base["fetched"] = len(records)
    base["skipped"] = skipped
    if not rows:
        base["message"] = "The API responded but no records matched the tracked commodities/markets."
        return base

    # De-duplicate against existing live rows (append-only: identical observations are skipped).
    dates = {r["price_date"] for r in rows}
    existing = (
        db.query(MarketPrice.commodity, MarketPrice.variety, MarketPrice.market, MarketPrice.price_date)
        .filter(MarketPrice.is_demo.is_(False), MarketPrice.price_date >= min(dates))
        .all()
    )
    seen = {(e[0], e[1], e[2], _as_date(e[3])) for e in existing}
    fresh: list[dict] = []
    for r in rows:
        key = (r["commodity"], r["variety"], r["market"], r["price_date"])
        if key in seen:
            continue
        seen.add(key)
        fresh.append(r)

    inserted = 0
    for i in range(0, len(fresh), CHUNK):
        db.execute(insert(MarketPrice), fresh[i : i + CHUNK])
        inserted += len(fresh[i : i + CHUNK])
    db.commit()
    base.update(
        ok=True,
        inserted=inserted,
        skipped=skipped + (len(rows) - len(fresh)),
        message=f"Fetched {len(records)} record(s) from data.gov.in; stored {inserted} new live price observation(s).",
    )
    return base


def market_data_status(db: Session) -> dict:
    demo_dates = db.query(func.min(MarketPrice.price_date), func.max(MarketPrice.price_date)).filter(
        MarketPrice.is_demo.is_(True)
    ).first()
    live_dates = db.query(func.min(MarketPrice.price_date), func.max(MarketPrice.price_date)).filter(
        MarketPrice.is_demo.is_(False)
    ).first()
    demo_count = db.query(func.count(MarketPrice.id)).filter(MarketPrice.is_demo.is_(True)).scalar() or 0
    live_count = db.query(func.count(MarketPrice.id)).filter(MarketPrice.is_demo.is_(False)).scalar() or 0
    return {
        "demo": {
            "available": demo_count > 0,
            "rows": int(demo_count),
            "from": _as_date(demo_dates[0]).isoformat() if demo_dates and demo_dates[0] else None,
            "to": _as_date(demo_dates[1]).isoformat() if demo_dates and demo_dates[1] else None,
            "source": settings.demo_market_source,
        },
        "live": {
            "configured": settings.data_gov_enabled,
            "available": live_count > 0,
            "rows": int(live_count),
            "from": _as_date(live_dates[0]).isoformat() if live_dates and live_dates[0] else None,
            "to": _as_date(live_dates[1]).isoformat() if live_dates and live_dates[1] else None,
            "source": LIVE_SOURCE,
            "note": (
                "Live data.gov.in (AGMARKNET) ingestion is configured; live rows are preferred wherever available."
                if settings.data_gov_enabled
                else "No DATA_GOV_API_KEY configured — market pages use the clearly-labelled demonstration dataset."
            ),
        },
        "thresholds": {
            "slight_pct": settings.price_slight_threshold_pct,
            "trend_pct": settings.price_trend_threshold_pct,
        },
    }
