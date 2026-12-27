"""Short-horizon price forecasting with scikit-learn and honest holdout metrics.

Method (transparent, reproducible):
  * Features are built only from past prices: lags (1,2,3,5,7,14,21,28 days), rolling mean & std
    (7/14/30 days), 7-day and 28-day momentum, and calendar cycles (day of week, month, day of year).
  * A GradientBoostingRegressor is evaluated on a CHRONOLOGICAL holdout (the most recent days are
    never used for training during evaluation). MAE, RMSE and MAPE are reported from that holdout.
  * The model is then refit on all available samples and rolled forward recursively for the horizon.
    Prediction intervals widen with the horizon using the holdout residual spread (80% band).
Predictions are statistical estimates, not guarantees.
"""
from __future__ import annotations

import math
import time
from datetime import date, timedelta

import numpy as np
from sqlalchemy.orm import Session
from sklearn.ensemble import GradientBoostingRegressor

from backend.models import MarketPrice, PricePrediction
from backend.services.market_common import classify_change, pct_change, select_series
from backend.utils.time import utcnow

MODEL_NAME = "GradientBoostingRegressor v1"
MODEL_LABEL = "GradientBoostingRegressor (scikit-learn) — price-only features"
LAGS = (1, 2, 3, 5, 7, 14, 21, 28)
ROLLS = (7, 14, 30)
MAX_LAG = max(LAGS)
MIN_ROWS = 50
DEFAULT_HORIZON = 14
MAX_HORIZON = 30
CACHE_TTL_SECONDS = 6 * 3600

FEATURE_NAMES = (
    [f"lag_{lag}" for lag in LAGS]
    + [f"roll_mean_{w}" for w in ROLLS]
    + [f"roll_std_{w}" for w in ROLLS]
    + ["dow_sin", "dow_cos", "month_sin", "month_cos", "doy_sin", "doy_cos", "momentum_7d", "momentum_28d"]
)

DISCLAIMER = (
    "This forecast is a statistical estimate produced from the price history stored in Smart Farmer "
    "using a GradientBoostingRegressor model. Error is measured on a chronological holdout (the most "
    "recent days were hidden from the model during testing). Actual mandi prices depend on arrivals, "
    "quality, demand, policy and weather and can move outside the interval shown. Use it as one input "
    "for planning — never as a guarantee or as the only reason to hold or sell a crop."
)

_CACHE: dict[tuple, tuple[float, dict]] = {}


def clear_cache() -> None:
    _CACHE.clear()


def _features(prices: list[float], target_date: date) -> list[float]:
    n = len(prices)
    feats: list[float] = []
    for lag in LAGS:
        feats.append(float(prices[n - lag]))
    for w in ROLLS:
        window = prices[max(0, n - w) : n]
        mean = sum(window) / len(window)
        var = sum((x - mean) ** 2 for x in window) / len(window)
        feats.extend([mean, math.sqrt(max(var, 0.0))])
    doy = target_date.timetuple().tm_yday
    feats.extend(
        [
            math.sin(2 * math.pi * target_date.weekday() / 7.0),
            math.cos(2 * math.pi * target_date.weekday() / 7.0),
            math.sin(2 * math.pi * (target_date.month - 1) / 12.0),
            math.cos(2 * math.pi * (target_date.month - 1) / 12.0),
            math.sin(2 * math.pi * doy / 365.25),
            math.cos(2 * math.pi * doy / 365.25),
            prices[n - 1] / prices[n - 7] - 1.0 if prices[n - 7] else 0.0,
            prices[n - 1] / prices[n - 28] - 1.0 if prices[n - 28] else 0.0,
        ]
    )
    return feats


def _new_model() -> GradientBoostingRegressor:
    return GradientBoostingRegressor(
        n_estimators=160,
        learning_rate=0.05,
        max_depth=3,
        subsample=0.9,
        min_samples_leaf=3,
        random_state=42,
        loss="squared_error",
    )


def _unavailable(commodity, variety, market, horizon, reason, rows=None, basis="demo") -> dict:
    pts = len(rows) if rows is not None else 0
    return {
        "available": False,
        "reason": reason,
        "commodity": commodity,
        "variety": variety,
        "market": market,
        "unit": "INR/quintal",
        "horizon_days": horizon,
        "basis": basis,
        "is_demo": basis == "demo",
        "points_available": pts,
        "min_points_required": MIN_ROWS,
        "forecast": [],
        "model": None,
        "summary": None,
        "disclaimer": DISCLAIMER,
    }


def get_forecast(
    db: Session,
    commodity: str,
    variety: str,
    market: str,
    horizon: int = DEFAULT_HORIZON,
    persist: bool = False,
    force: bool = False,
) -> dict:
    horizon = max(1, min(MAX_HORIZON, int(horizon or DEFAULT_HORIZON)))
    rows, basis = select_series(db, commodity, variety, market, min_points=MIN_ROWS)
    if not rows:
        demo_rows, _ = select_series(db, commodity, variety, market, min_points=1, basis="demo")
        return _unavailable(
            commodity, variety, market, horizon,
            "No price history is stored for this commodity, variety and market combination.",
            demo_rows, "demo",
        )
    if len(rows) < MIN_ROWS:
        return _unavailable(
            commodity, variety, market, horizon,
            f"At least {MIN_ROWS} daily price points are needed for a chronological train/test split; "
            f"only {len(rows)} are available for this series.",
            rows, basis,
        )

    dates = [r.price_date for r in rows]
    prices = [float(r.modal_price) for r in rows]
    last_date, last_price = dates[-1], prices[-1]
    cache_key = (commodity, variety, market, horizon, last_date.isoformat(), len(rows), basis)
    now = time.time()
    if not force and cache_key in _CACHE:
        ts, cached = _CACHE[cache_key]
        if now - ts < CACHE_TTL_SECONDS:
            result = dict(cached)
            result["cached"] = True
            if persist:
                _persist(db, result)
            return result

    # ---- build supervised samples (features only use information available before target day) ----
    X: list[list[float]] = []
    y: list[float] = []
    sample_dates: list[date] = []
    for i in range(MAX_LAG, len(prices)):
        X.append(_features(prices[:i], dates[i]))
        y.append(prices[i])
        sample_dates.append(dates[i])
    X_arr = np.asarray(X, dtype=float)
    y_arr = np.asarray(y, dtype=float)
    n_samples = len(y_arr)
    n_test = min(28, max(7, n_samples // 5))
    n_train = n_samples - n_test
    if n_train < 12:
        return _unavailable(
            commodity, variety, market, horizon,
            "Not enough samples to train and validate the forecast model reliably.",
            rows, basis,
        )

    X_train, y_train = X_arr[:n_train], y_arr[:n_train]
    X_test, y_test = X_arr[n_train:], y_arr[n_train:]

    eval_model = _new_model()
    eval_model.fit(X_train, y_train)
    preds = eval_model.predict(X_test)
    residuals = y_test - preds
    mae = float(np.mean(np.abs(residuals)))
    rmse = float(np.sqrt(np.mean(residuals**2)))
    mask = y_test != 0
    mape = float(np.mean(np.abs(residuals[mask] / y_test[mask])) * 100.0) if mask.any() else 0.0
    residual_std = float(np.std(residuals, ddof=1)) if len(residuals) > 1 else float(np.std(residuals))
    residual_std = max(residual_std, 0.008 * last_price)  # floor so the band is never unrealistically tight

    final_model = _new_model()
    final_model.fit(X_arr, y_arr)

    # ---- recursive roll-forward forecast ----
    sim = list(prices)
    forecast: list[dict] = []
    for h in range(1, horizon + 1):
        target_date = last_date + timedelta(days=h)
        row = np.asarray([_features(sim, target_date)], dtype=float)
        raw = float(final_model.predict(row)[0])
        pred = max(1.0, raw)
        streak = residual_std * math.sqrt(h)
        lower = max(1.0, pred - 1.2816 * streak)
        upper = pred + 1.2816 * streak
        chg = pct_change(pred, last_price)
        forecast.append(
            {
                "target_date": target_date.isoformat(),
                "horizon_day": h,
                "predicted_modal_price": round(pred, 1),
                "lower_bound": round(lower, 1),
                "upper_bound": round(upper, 1),
                "expected_change_pct": chg,
                "direction": classify_change(chg)["label"],
            }
        )
        sim.append(pred)

    end = forecast[-1]
    reliability = "Moderate" if mape <= 4.0 else "Low"
    reliability_note = (
        f"Chronological holdout on the last {n_test} day(s): MAPE {mape:.2f}%, MAE ₹{mae:.1f}/quintal, "
        f"RMSE ₹{rmse:.1f}/quintal. "
        + ("Typical error is small relative to the price level." if reliability == "Moderate" else "Typical error is large relative to the price level — treat the forecast with caution.")
    )
    trained_at = utcnow()
    result = {
        "available": True,
        "reason": None,
        "commodity": commodity,
        "variety": variety,
        "market": market,
        "state": rows[-1].state,
        "unit": "INR/quintal",
        "basis": basis,
        "is_demo": basis == "demo",
        "source": rows[-1].source,
        "horizon_days": horizon,
        "last_actual_date": last_date.isoformat(),
        "last_actual_price": round(last_price, 1),
        "history_window": {
            "from": dates[0].isoformat(),
            "to": dates[-1].isoformat(),
            "points": len(rows),
        },
        "model": {
            "name": MODEL_NAME,
            "label": MODEL_LABEL,
            "version": "v1",
            "feature_names": FEATURE_NAMES,
            "lags_days": list(LAGS),
            "split": "chronological holdout (most recent days withheld from training)",
            "train_rows": int(n_train),
            "test_rows": int(n_test),
            "trained_at": trained_at.isoformat(),
            "mae": round(mae, 2),
            "rmse": round(rmse, 2),
            "mape_pct": round(mape, 2),
            "residual_std": round(residual_std, 2),
            "interval": "80% prediction band (1.2816 × residual std × √horizon)",
        },
        "forecast": forecast,
        "summary": {
            "expected_price_end": end["predicted_modal_price"],
            "expected_change_pct": end["expected_change_pct"],
            "expected_change_abs": round(end["predicted_modal_price"] - last_price, 1),
            "direction": end["direction"],
            "interval_low_end": end["lower_bound"],
            "interval_high_end": end["upper_bound"],
            "reliability": reliability,
            "reliability_note": reliability_note,
        },
        "generated_at": trained_at.isoformat(),
        "cached": False,
        "disclaimer": DISCLAIMER,
    }
    _CACHE[cache_key] = (now, result)
    if persist:
        _persist(db, result)
    return result


def _persist(db: Session, result: dict) -> None:
    """Replace stored predictions for this series/last-date/horizon with the freshly trained ones."""
    try:
        price_date = date.fromisoformat(result["last_actual_date"])
        db.query(PricePrediction).filter(
            PricePrediction.commodity == result["commodity"],
            PricePrediction.variety == result["variety"],
            PricePrediction.market == result["market"],
            PricePrediction.price_date == price_date,
            PricePrediction.model_name == MODEL_NAME,
        ).delete(synchronize_session=False)
        m = result["model"]
        s = result["summary"]
        trained_at = utcnow()
        rows = []
        for point in result["forecast"]:
            if point["target_date"] > result["last_actual_date"] and point["horizon_day"] <= result["horizon_days"]:
                rows.append(
                    PricePrediction(
                        commodity=result["commodity"],
                        variety=result["variety"],
                        market=result["market"],
                        state=result.get("state") or "",
                        price_date=price_date,
                        target_date=date.fromisoformat(point["target_date"]),
                        horizon_day=point["horizon_day"],
                        predicted_modal_price=point["predicted_modal_price"],
                        lower_bound=point["lower_bound"],
                        upper_bound=point["upper_bound"],
                        expected_change_pct=point["expected_change_pct"] or 0.0,
                        direction=point["direction"],
                        model_name=MODEL_NAME,
                        mae=m["mae"],
                        rmse=m["rmse"],
                        mape=m["mape_pct"],
                        training_rows=m["train_rows"],
                        test_rows=m["test_rows"],
                        trained_at=trained_at,
                        is_demo=result["is_demo"],
                    )
                )
        # Remove any stale horizons that are no longer part of this forecast request for the same model.
        if rows:
            latest_h = max(r.horizon_day for r in rows)
            db.query(PricePrediction).filter(
                PricePrediction.commodity == result["commodity"],
                PricePrediction.variety == result["variety"],
                PricePrediction.market == result["market"],
                PricePrediction.price_date == price_date,
                PricePrediction.model_name == MODEL_NAME,
                PricePrediction.horizon_day > latest_h,
            ).delete(synchronize_session=False)
            db.add_all(rows)
            # Keep the summary fields aligned even when the cached result was reused.
            for r in rows:
                r.expected_change_pct = r.expected_change_pct or 0.0
            db.flush()
        db.commit()
        _ = s
    except Exception:
        db.rollback()
