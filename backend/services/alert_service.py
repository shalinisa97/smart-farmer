"""Price alerts: CRUD + evaluation against the latest stored market prices."""
from __future__ import annotations



import statistics
from datetime import date, timedelta

from sqlalchemy.orm import Session

from backend.models import PriceAlert, User
from backend.services import market_service
from backend.services.market_common import pct_change
from backend.utils.time import today_ist

ALERT_TYPES = market_service.ALERT_TYPES
PCT_TYPES = ("pct_increase", "pct_decrease")


def serialize_alert(a: PriceAlert) -> dict:
    cfg = market_service.commodity_config(a.commodity)
    threshold = a.threshold_value
    if a.alert_type in PCT_TYPES or a.alert_type == "nearby_opportunity":
        unit = "%"
    elif a.alert_type == "new_data":
        unit = None
    else:
        unit = "INR/quintal"
    return {
        "id": a.id,
        "commodity": a.commodity,
        "crop_slug": cfg["crop_slug"] if cfg else None,
        "market": a.market,
        "state": a.state,
        "alert_type": a.alert_type,
        "alert_type_label": market_service.ALERT_TYPE_LABELS.get(a.alert_type, a.alert_type),
        "threshold_value": threshold,
        "threshold_unit": unit,
        "description": describe_alert(a),
        "active": a.active,
        "last_triggered_on": a.last_triggered_on.isoformat() if a.last_triggered_on else None,
        "last_message": a.last_message,
        "triggered_count": a.triggered_count,
        "created_at": a.created_at.isoformat(),
    }


def describe_alert(a: PriceAlert) -> str:
    scope = f"at {a.market}" if a.market and a.market != "Any market" else "in any tracked market"
    if a.state:
        scope += f" ({a.state})"
    thr = a.threshold_value
    if a.alert_type == "target_above":
        return f"{a.commodity} modal price rises to or above ₹{thr:,.0f}/quintal {scope}"
    if a.alert_type == "target_below":
        return f"{a.commodity} modal price falls to or below ₹{thr:,.0f}/quintal {scope}"
    if a.alert_type == "pct_increase":
        return f"{a.commodity} price increases by at least {thr:g}% in a single day {scope}"
    if a.alert_type == "pct_decrease":
        return f"{a.commodity} price decreases by at least {thr:g}% in a single day {scope}"
    if a.alert_type == "nearby_opportunity":
        return f"A market offers at least {thr:g}% above the average {a.commodity} price" + (f" in {a.state}" if a.state else " across tracked markets")
    if a.alert_type == "new_data":
        return f"New price data arrives for {a.commodity}"
    return a.alert_type_label if hasattr(a, "alert_type_label") else a.alert_type


def _latest_commodity_date(db: Session, commodity: str, market: str | None = None, state: str | None = None) -> tuple[str, date] | None:
    basis = market_service.resolve_basis(db, commodity, None, market, state, None)
    q = market_service._filtered_price_query(db, commodity, None, market, state, None, basis)
    raw = q.with_entities(market_service.func.max(market_service.MarketPrice.price_date)).scalar()
    if not raw:
        return None
    return basis, date.fromisoformat(str(raw)[:10])


def create_alert(db: Session, user: User, payload: dict) -> PriceAlert:
    cfg = market_service.commodity_config(payload.get("commodity"))
    if not cfg:
        raise ValueError("Choose a commodity for the price alert.")
    alert_type = payload.get("alert_type")
    if alert_type not in ALERT_TYPES:
        raise ValueError("Choose a valid alert type.")
    market = (payload.get("market") or "").strip()
    if alert_type == "new_data":
        market = ""  # new data alerts watch the whole commodity
    if market and market not in market_service.data_loader.market_config()["markets"]:
        raise ValueError("Unknown market for the alert.")
    threshold = payload.get("threshold_value")
    if alert_type != "new_data":
        try:
            threshold = float(threshold)
        except (TypeError, ValueError):
            raise ValueError("Enter a threshold value.")
        if threshold <= 0:
            raise ValueError("Threshold must be greater than zero.")
        if alert_type in PCT_TYPES and threshold > 100:
            raise ValueError("A percentage threshold cannot exceed 100.")
        if alert_type == "nearby_opportunity" and threshold > 200:
            raise ValueError("Percentage above the average looks too large — please check the threshold.")
        if alert_type in ("target_above", "target_below") and threshold > 200000:
            raise ValueError("Target price looks too large — please check it is per quintal.")
    else:
        threshold = None
    state = (payload.get("state") or "").strip() or None
    if alert_type == "nearby_opportunity" and not state and not payload.get("all_states"):
        state = user.state
    if state and state not in market_service.data_loader.states_by_name():
        raise ValueError("Unknown state for the alert.")
    if market and state:
        meta = market_service.data_loader.market_config()["markets"][market]
        if meta["state"] != state:
            raise ValueError("The selected market is not in the selected state.")
    alert = PriceAlert(
        user_id=user.id,
        commodity=cfg["name"],
        market=market or "Any market",
        state=state or "",
        alert_type=alert_type,
        threshold_value=threshold,
        active=True,
    )
    if alert_type == "new_data":
        latest = _latest_commodity_date(db, cfg["name"])
        alert.last_triggered_on = latest[1] if latest else today_ist()
    # sensible default for market = Any
    if payload.get("market") is None and alert_type != "new_data":
        alert.market = "Any market"
    db.add(alert)
    db.commit()
    db.refresh(alert)
    return alert


def list_alerts(db: Session, user: User, active_only: bool = False) -> list[PriceAlert]:
    q = db.query(PriceAlert).filter(PriceAlert.user_id == user.id)
    if active_only:
        q = q.filter(PriceAlert.active.is_(True))
    return q.order_by(PriceAlert.active.desc(), PriceAlert.created_at.desc(), PriceAlert.id.desc()).all()


def get_alert(db: Session, user: User, alert_id: int) -> PriceAlert | None:
    return db.query(PriceAlert).filter(PriceAlert.id == alert_id, PriceAlert.user_id == user.id).first()


def update_alert(db: Session, user: User, alert_id: int, payload: dict) -> PriceAlert:
    alert = get_alert(db, user, alert_id)
    if not alert:
        raise ValueError("Alert not found.")
    if "active" in payload and payload["active"] is not None:
        alert.active = bool(payload["active"])
    if "threshold_value" in payload and payload["threshold_value"] is not None and alert.alert_type != "new_data":
        try:
            val = float(payload["threshold_value"])
        except (TypeError, ValueError):
            raise ValueError("Enter a valid threshold value.")
        if val <= 0:
            raise ValueError("Threshold must be greater than zero.")
        if alert.alert_type in PCT_TYPES and val > 100:
            raise ValueError("A percentage threshold cannot exceed 100.")
        alert.threshold_value = val
    db.commit()
    db.refresh(alert)
    return alert


def delete_alert(db: Session, user: User, alert_id: int) -> bool:
    alert = get_alert(db, user, alert_id)
    if not alert:
        return False
    db.delete(alert)
    db.commit()
    return True


def _dedupe_key(alert: PriceAlert, on_date: date) -> str:
    return f"price_alert:{alert.id}:{on_date.isoformat()}"


def _evaluate_one(db: Session, alert: PriceAlert) -> dict | None:
    """Return a trigger dict if the alert condition is met for the latest data, else None."""
    found = _latest_commodity_date(
        db, alert.commodity, None if alert.market in ("", "Any market", None) else alert.market, alert.state or None
    )
    if not found:
        return None
    basis, latest_date = found
    market = None if alert.market in ("", "Any market") else alert.market
    grouped = market_service._recent_rows_by_series(
        db, alert.commodity, None, market, alert.state or None, None, basis, latest_date
    )
    series = []
    for key, rows in grouped.items():
        if rows[-1].price_date != latest_date:
            continue
        prev = rows[-2] if len(rows) >= 2 else None
        cur = rows[-1]
        series.append(
            {
                "variety": cur.variety,
                "market": cur.market,
                "state": cur.state,
                "modal": cur.modal_price,
                "min": cur.min_price,
                "max": cur.max_price,
                "prev": prev.modal_price if prev else None,
                "change_pct": pct_change(cur.modal_price, prev.modal_price) if prev else None,
            }
        )
    if not series:
        return None

    atype = alert.alert_type
    if atype == "new_data":
        if alert.last_triggered_on is None or latest_date > alert.last_triggered_on:
            return {
                "triggered_on": latest_date,
                "title": f"New price data for {alert.commodity}",
                "message": f"Fresh {basis} price observations for {alert.commodity} are available for {latest_date.strftime('%d %b %Y')} across {len(series)} market-variety series.",
                "severity": "info",
            }
        return None

    # Already evaluated for this data date?
    if alert.last_triggered_on == latest_date:
        return None

    thr = float(alert.threshold_value or 0)
    if atype == "target_above":
        hit = max(series, key=lambda s: s["modal"])
        if hit["modal"] >= thr:
            return {
                "triggered_on": latest_date,
                "title": f"{alert.commodity} reached your target price",
                "message": f"{alert.commodity} ({hit['variety']}) at {hit['market']} is ₹{hit['modal']:,.0f}/q on {latest_date.strftime('%d %b %Y')} — at or above your target of ₹{thr:,.0f}/q.",
                "severity": "info",
            }
    elif atype == "target_below":
        hit = min(series, key=lambda s: s["modal"])
        if hit["modal"] <= thr:
            return {
                "triggered_on": latest_date,
                "title": f"{alert.commodity} fell to your alert price",
                "message": f"{alert.commodity} ({hit['variety']}) at {hit['market']} is ₹{hit['modal']:,.0f}/q on {latest_date.strftime('%d %b %Y')} — at or below your alert level of ₹{thr:,.0f}/q.",
                "severity": "warning",
            }
    elif atype == "pct_increase":
        hits = [s for s in series if s["change_pct"] is not None and s["change_pct"] >= thr]
        if hits:
            hit = max(hits, key=lambda s: s["change_pct"])
            return {
                "triggered_on": latest_date,
                "title": f"{alert.commodity} price jumped {hit['change_pct']:+.1f}%",
                "message": f"{alert.commodity} ({hit['variety']}) at {hit['market']} rose {hit['change_pct']:+.2f}% to ₹{hit['modal']:,.0f}/q on {latest_date.strftime('%d %b %Y')} (threshold: {thr:g}%).",
                "severity": "info",
            }
    elif atype == "pct_decrease":
        hits = [s for s in series if s["change_pct"] is not None and s["change_pct"] <= -thr]
        if hits:
            hit = min(hits, key=lambda s: s["change_pct"])
            return {
                "triggered_on": latest_date,
                "title": f"{alert.commodity} price dropped {hit['change_pct']:+.1f}%",
                "message": f"{alert.commodity} ({hit['variety']}) at {hit['market']} fell {hit['change_pct']:+.2f}% to ₹{hit['modal']:,.0f}/q on {latest_date.strftime('%d %b %Y')} (threshold: {thr:g}%).",
                "severity": "warning",
            }
    elif atype == "nearby_opportunity":
        by_market: dict[str, list[float]] = {}
        for s in series:
            by_market.setdefault(s["market"], []).append(s["modal"])
        averages = {m: statistics.fmean(v) for m, v in by_market.items() if v}
        if len(averages) >= 2:
            overall = statistics.fmean(averages.values())
            best_market = max(averages, key=lambda m: averages[m])
            above = round((averages[best_market] - overall) / overall * 100.0, 2) if overall else 0.0
            if above >= thr:
                return {
                    "triggered_on": latest_date,
                    "title": f"Better price opportunity for {alert.commodity}",
                    "message": f"{best_market} is paying about ₹{averages[best_market]:,.0f}/q for {alert.commodity} on {latest_date.strftime('%d %b %Y')} — {above:+.1f}% above the average of ₹{overall:,.0f}/q across {len(averages)} markets (threshold: {thr:g}%). Check transport cost before deciding.",
                    "severity": "info",
                }
    return None


def evaluate_alerts(db: Session, user: User, commit: bool = True) -> list[dict]:
    """Evaluate all active alerts for a user; trigger notifications for conditions that are met."""
    from backend.services.notification_service import create_notification

    triggered: list[dict] = []
    alerts = list_alerts(db, user, active_only=True)
    for alert in alerts:
        try:
            result = _evaluate_one(db, alert)
        except Exception:
            db.rollback()
            continue
        if not result:
            continue
        alert.last_triggered_on = result["triggered_on"]
        alert.last_message = result["message"]
        alert.triggered_count = (alert.triggered_count or 0) + 1
        db.commit()
        create_notification(
            db,
            user,
            "price",
            result["title"],
            result["message"],
            severity=result["severity"],
            link="/market",
            dedupe_key=_dedupe_key(alert, result["triggered_on"]),
        )
        triggered.append(
            {
                "alert_id": alert.id,
                "commodity": alert.commodity,
                "alert_type": alert.alert_type,
                "title": result["title"],
                "message": result["message"],
                "triggered_on": result["triggered_on"].isoformat(),
            }
        )
    return triggered




