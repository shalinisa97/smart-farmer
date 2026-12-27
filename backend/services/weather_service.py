"""Weather intelligence: Open-Meteo live data (no API key needed) with an honest labelled fallback.

If the live provider is unreachable, a deterministic *demonstration* forecast is generated and flagged
`is_demo=True` with a clear source label. Demo data is never presented as live weather.
"""
from __future__ import annotations

import json
import math
import zlib
from datetime import date, datetime, timedelta
from pathlib import Path

import httpx
import numpy as np

from backend.core.config import BACKEND_DIR, settings
from backend.models import Farm, WeatherRecord
from backend.services import data_loader
from backend.services.crop_stages import stage_name_for_das
from backend.utils.time import today_ist, utcnow

GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
_CACHE_FILE = BACKEND_DIR / ".cache" / "geocode.json"
_geocode_mem: dict[str, dict] | None = None

WMO: dict[int, tuple[str, str]] = {
    0: ("Clear sky", "sunny"),
    1: ("Mainly clear", "sunny"),
    2: ("Partly cloudy", "partly_cloudy"),
    3: ("Overcast", "cloudy"),
    45: ("Fog", "fog"),
    48: ("Rime fog", "fog"),
    51: ("Light drizzle", "drizzle"),
    53: ("Drizzle", "drizzle"),
    55: ("Dense drizzle", "drizzle"),
    56: ("Freezing drizzle", "drizzle"),
    57: ("Freezing drizzle", "drizzle"),
    61: ("Light rain", "rain"),
    63: ("Moderate rain", "rain"),
    65: ("Heavy rain", "heavy_rain"),
    66: ("Freezing rain", "rain"),
    67: ("Freezing rain", "rain"),
    71: ("Light snow", "snow"),
    73: ("Snow", "snow"),
    75: ("Heavy snow", "snow"),
    77: ("Snow grains", "snow"),
    80: ("Light rain showers", "rain"),
    81: ("Rain showers", "rain"),
    82: ("Violent rain showers", "heavy_rain"),
    85: ("Snow showers", "snow"),
    86: ("Heavy snow showers", "snow"),
    95: ("Thunderstorm", "storm"),
    96: ("Thunderstorm with hail", "storm"),
    99: ("Thunderstorm with heavy hail", "storm"),
}


def describe_code(code: int | None) -> tuple[str, str]:
    if code is None:
        return ("Unknown", "cloudy")
    return WMO.get(int(code), ("Mixed conditions", "cloudy"))


# ---------------------------------------------------------------------------------------------
# Geocoding (for weather / market distance) — optional, always falls back to state centre
# ---------------------------------------------------------------------------------------------
def _load_geo_cache() -> dict:
    global _geocode_mem
    if _geocode_mem is None:
        try:
            _geocode_mem = json.loads(_CACHE_FILE.read_text(encoding="utf-8"))
        except Exception:
            _geocode_mem = {}
    return _geocode_mem


def _save_geo_cache() -> None:
    try:
        _CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        _CACHE_FILE.write_text(json.dumps(_geocode_mem or {}, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass


def _geocode_query(name: str, state: str | None = None) -> dict | None:
    key = f"{name.strip().lower()}|{(state or '').strip().lower()}"
    cache = _load_geo_cache()
    if key in cache:
        return cache[key]
    try:
        r = httpx.get(
            GEOCODE_URL,
            params={"name": name, "count": 8, "language": "en", "format": "json", "countryCode": "IN"},
            timeout=6.0,
        )
        r.raise_for_status()
        results = r.json().get("results") or []
    except Exception:
        results = []
    best = None
    if state:
        for item in results:
            admin1 = (item.get("admin1") or "").lower()
            if admin1 and (state.lower() in admin1 or admin1 in state.lower()):
                best = item
                break
    if best is None and results:
        best = results[0]
    result = None
    if best:
        result = {
            "lat": round(float(best["latitude"]), 4),
            "lon": round(float(best["longitude"]), 4),
            "name": best.get("name"),
            "admin1": best.get("admin1"),
        }
    cache[key] = result  # cache misses too, to avoid repeated slow calls
    _save_geo_cache()
    return result


def resolve_location(farm: Farm | None, fallback_state: str | None = None) -> dict:
    """Find coordinates for a farm. GPS/manual coordinates → geocoded village → district → state centre."""
    if farm is not None:
        if farm.latitude is not None and farm.longitude is not None:
            return {
                "lat": round(float(farm.latitude), 4),
                "lon": round(float(farm.longitude), 4),
                "precision": "farm_coordinates",
                "label": f"Your farm coordinates ({farm.latitude:.3f}, {farm.longitude:.3f})",
                "source": farm.location_source or "manual",
            }
        for level, name in (("village", farm.village), ("district", farm.district)):
            if not name:
                continue
            hit = _geocode_query(name, farm.state)
            if hit:
                return {
                    "lat": hit["lat"],
                    "lon": hit["lon"],
                    "precision": f"{level}_geocoded",
                    "label": f"{hit.get('name') or name}, {farm.state} (approximate {level} centre)",
                    "source": "open-meteo-geocoding",
                }
    state_name = farm.state if farm else fallback_state
    region = data_loader.states_by_name().get(state_name or "")
    if region:
        return {
            "lat": region["lat"],
            "lon": region["lon"],
            "precision": "state_centre",
            "label": f"{region['name']} (state centre — add GPS coordinates for a more local forecast)",
            "source": "state-centroid",
        }
    return {"lat": 22.9734, "lon": 78.6569, "precision": "country_centre", "label": "Central India (default location)", "source": "default"}


# ---------------------------------------------------------------------------------------------
# Live provider (Open-Meteo)
# ---------------------------------------------------------------------------------------------
def fetch_live(lat: float, lon: float, timeout: float | None = None) -> dict:
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,is_day",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset",
        "hourly": "relative_humidity_2m",
        "timezone": "Asia/Kolkata",
        "forecast_days": 7,
    }
    with httpx.Client(timeout=timeout or settings.weather_timeout_seconds) as client:
        r = client.get(FORECAST_URL, params=params)
        r.raise_for_status()
        raw = r.json()

    cur = raw.get("current") or {}
    daily_raw = raw.get("daily") or {}
    hourly_raw = raw.get("hourly") or {}
    hum_by_date: dict[str, list[float]] = {}
    for t, h in zip(hourly_raw.get("time") or [], hourly_raw.get("relative_humidity_2m") or []):
        if h is not None:
            hum_by_date.setdefault(str(t)[:10], []).append(float(h))

    daily = []
    times = daily_raw.get("time") or []
    for i, d in enumerate(times):
        code = (daily_raw.get("weather_code") or [None])[i]
        condition, icon = describe_code(code)
        hvals = hum_by_date.get(str(d), [])
        rain = daily_raw.get("precipitation_sum") or []
        probs = daily_raw.get("precipitation_probability_max") or []
        daily.append(
            {
                "date": str(d),
                "code": code,
                "condition": condition,
                "icon": icon,
                "tmax": _f((daily_raw.get("temperature_2m_max") or [None])[i]),
                "tmin": _f((daily_raw.get("temperature_2m_min") or [None])[i]),
                "rain_mm": round(float(rain[i] or 0), 1) if i < len(rain) else 0.0,
                "rain_prob": int(probs[i]) if i < len(probs) and probs[i] is not None else None,
                "wind_max": _f((daily_raw.get("wind_speed_10m_max") or [None])[i]),
                "humidity_mean": round(sum(hvals) / len(hvals), 1) if hvals else None,
                "sunrise": (daily_raw.get("sunrise") or [None])[i],
                "sunset": (daily_raw.get("sunset") or [None])[i],
            }
        )
    cur_code = cur.get("weather_code")
    cur_cond, cur_icon = describe_code(cur_code)
    return {
        "source": "Open-Meteo (open-meteo.com) — live forecast API; for official warnings also check IMD",
        "source_short": "Open-Meteo (live)",
        "is_demo": False,
        "fetched_at": utcnow().isoformat(),
        "timezone": raw.get("timezone", "Asia/Kolkata"),
        "current": {
            "time": cur.get("time"),
            "temp": _f(cur.get("temperature_2m")),
            "feels_like": _f(cur.get("apparent_temperature")),
            "humidity": _f(cur.get("relative_humidity_2m")),
            "wind": _f(cur.get("wind_speed_10m")),
            "precipitation": _f(cur.get("precipitation")) or 0.0,
            "code": cur_code,
            "condition": cur_cond,
            "icon": cur_icon,
            "is_day": bool(cur.get("is_day", 1)),
        },
        "daily": daily,
    }


def _f(v) -> float | None:
    return None if v is None else round(float(v), 1)


# ---------------------------------------------------------------------------------------------
# Honest demo fallback
# ---------------------------------------------------------------------------------------------
def demo_forecast(lat: float, lon: float, days: int = 7, start: date | None = None, seed_salt: str = "") -> dict:
    start = start or today_ist()
    rng = np.random.RandomState(zlib.crc32(f"{start.isoformat()}|{lat:.2f}|{lon:.2f}|{seed_salt}".encode()))
    daily = []
    for i in range(days):
        d = start + timedelta(days=i)
        doy = d.timetuple().tm_yday / 365.25
        seasonal = math.cos(2 * math.pi * (doy - 0.36))  # hottest around May
        base = 26.0 + 6.5 * seasonal - max(0.0, lat - 21.0) * 0.32 + float(rng.normal(0, 1.1))
        monsoon = 6 <= d.month <= 9
        ne_monsoon = d.month in (10, 11, 12) and lat < 16
        wet = (62 if monsoon else 22 if ne_monsoon else 6) + float(rng.normal(0, 12))
        rain_prob = int(max(2, min(96, wet)))
        tmax = round(base + 4.5 + float(rng.normal(0, 0.8)), 1)
        tmin = round(base - 4.5 + float(rng.normal(0, 0.8)), 1)
        if rng.rand() < rain_prob / 100 * 0.55:
            rain = round(float(rng.exponential(10 if monsoon else 6)) + 1.0, 1)
        else:
            rain = 0.0
        code = 0
        if rain >= 25:
            code = 65
        elif rain >= 8:
            code = 63
        elif rain > 0.4:
            code = 61
        else:
            c = rng.rand()
            code = 0 if c < 0.45 else 1 if c < 0.65 else 2 if c < 0.85 else 3
        condition, icon = describe_code(code)
        hum = int(max(25, min(97, (78 if monsoon else 55 if not ne_monsoon else 72) + float(rng.normal(0, 7)))))
        wind = round(float(max(3, rng.normal(11 if monsoon else 8, 4))), 1)
        daily.append(
            {
                "date": d.isoformat(),
                "code": code,
                "condition": condition,
                "icon": icon,
                "tmax": tmax,
                "tmin": tmin,
                "rain_mm": rain,
                "rain_prob": rain_prob,
                "wind_max": wind,
                "humidity_mean": hum,
                "sunrise": None,
                "sunset": None,
            }
        )
    now = datetime.now()
    today = daily[0]
    hour_frac = now.hour + now.minute / 60
    temp_now = round(today["tmin"] + (today["tmax"] - today["tmin"]) * (0.5 + 0.5 * math.cos(2 * math.pi * (hour_frac - 14.5) / 24)), 1)
    cur_code = today["code"]
    condition, icon = describe_code(cur_code)
    return {
        "source": "Smart Farmer demonstration weather (simulated) — live weather service was not reachable",
        "source_short": "Demonstration data (simulated)",
        "is_demo": True,
        "fetched_at": utcnow().isoformat(),
        "timezone": "Asia/Kolkata",
        "current": {
            "time": now.strftime("%Y-%m-%dT%H:%M"),
            "temp": temp_now,
            "feels_like": round(temp_now + (2 if today["humidity_mean"] > 75 else 0), 1),
            "humidity": today["humidity_mean"],
            "wind": round(today["wind_max"] * 0.55, 1),
            "precipitation": round(today["rain_mm"] * 0.3, 1) if today["rain_mm"] else 0.0,
            "code": cur_code,
            "condition": condition,
            "icon": icon,
            "is_day": 6 <= now.hour < 18,
        },
        "daily": daily,
    }


def _persist(db, farm: Farm | None, loc: dict, data: dict) -> None:
    fetched = utcnow()
    fetched_at = datetime.fromisoformat(data["fetched_at"])
    rows = []
    for i, d in enumerate(data["daily"]):
        rows.append(
            WeatherRecord(
                farm_id=farm.id if farm else None,
                latitude=loc["lat"],
                longitude=loc["lon"],
                location_precision=loc["precision"],
                valid_date=date.fromisoformat(d["date"]),
                is_forecast=True,
                temp_current=data["current"]["temp"] if i == 0 else None,
                temp_min=d["tmin"],
                temp_max=d["tmax"],
                rainfall_mm=d["rain_mm"],
                precipitation_probability=d["rain_prob"],
                humidity=d["humidity_mean"],
                wind_kmh=d["wind_max"],
                weather_code=d["code"],
                condition=d["condition"],
                source=data["source_short"],
                is_demo=data["is_demo"],
                raw={"location": loc["label"], "fetched_at": fetched_at.isoformat()},
                fetched_at=fetched,
            )
        )
    db.add_all(rows)
    db.commit()


def get_forecast(db, farm: Farm | None, fallback_state: str | None = None, persist: bool = True, force_demo: bool = False) -> dict:
    loc = resolve_location(farm, fallback_state=fallback_state)
    data: dict | None = None
    if settings.weather_live_enabled and not force_demo:
        try:
            data = fetch_live(loc["lat"], loc["lon"])
        except Exception:
            data = None
    if data is None:
        data = demo_forecast(loc["lat"], loc["lon"])
    data["location"] = loc
    if persist:
        try:
            _persist(db, farm, loc, data)
        except Exception:
            db.rollback()
    return data


# ---------------------------------------------------------------------------------------------
# Structured summary for other engines (threat, chat)
# ---------------------------------------------------------------------------------------------
def summarise(weather: dict) -> dict:
    daily = weather.get("daily") or []
    if not daily:
        return {}
    rains = [d.get("rain_mm") or 0 for d in daily]
    tmaxs = [d["tmax"] for d in daily if d.get("tmax") is not None] or [30]
    tmins = [d["tmin"] for d in daily if d.get("tmin") is not None] or [20]
    hums = [d["humidity_mean"] for d in daily if d.get("humidity_mean") is not None] or [60]
    winds = [d.get("wind_max") or 0 for d in daily]
    return {
        "avg_temp": round(sum((a + b) / 2 for a, b in zip(tmaxs, tmins)) / max(len(tmaxs), 1), 1),
        "avg_humidity": round(sum(hums) / len(hums), 1),
        "tmax_max": max(tmaxs),
        "tmin_min": min(tmins),
        "rain_7d": round(sum(rains), 1),
        "max_daily_rain": max(rains) if rains else 0,
        "avg_wind": round(sum(winds) / len(winds), 1),
        "max_wind": max(winds) if winds else 0,
        "days": len(daily),
    }


# ---------------------------------------------------------------------------------------------
# Agricultural advisories (rule-based, transparent)
# ---------------------------------------------------------------------------------------------
def _fmt_day(iso: str) -> str:
    try:
        return date.fromisoformat(iso).strftime("%a, %d %b")
    except Exception:
        return iso


def _advisory(code, title, level, what, when, stage, before, during, after, trigger):
    return {
        "code": code,
        "title": title,
        "level": level,
        "what": what,
        "when": when,
        "crop_stage_affected": stage,
        "before": before,
        "during": during,
        "after": after,
        "trigger": trigger,
    }


def build_advisories(weather: dict, crop_data: dict | None = None, das: int | None = None) -> list[dict]:
    daily = weather.get("daily") or []
    if not daily:
        return []
    summary = summarise(weather)
    stage = stage_name_for_das(crop_data, das) if crop_data and das is not None else None
    stage_txt = f"{crop_data['name']} — {stage}" if crop_data and stage else (crop_data["name"] if crop_data else "Your crop")
    water_need = (crop_data or {}).get("water_requirement")
    crop_name = crop_data["name"] if crop_data else "your crop"
    advisories: list[dict] = []

    # 1. Heavy rain ---------------------------------------------------------------------------
    heavy_days = [d for d in daily if (d.get("rain_mm") or 0) >= 25 or ((d.get("rain_prob") or 0) >= 85 and (d.get("rain_mm") or 0) >= 12)]
    if heavy_days:
        peak = max(heavy_days, key=lambda d: (d.get("rain_mm") or 0))
        level = "High" if (peak.get("rain_mm") or 0) >= 50 else "Medium"
        when = f"{_fmt_day(peak['date'])} ({peak['date']})" + (f" — and {len(heavy_days) - 1} more day(s) in the next 7 days" if len(heavy_days) > 1 else "")
        advisories.append(
            _advisory(
                "heavy_rain", "Heavy rainfall likely", level,
                f"About {peak.get('rain_mm', 0):.0f} mm rain is forecast on {_fmt_day(peak['date'])} (7-day total ~{summary['rain_7d']:.0f} mm). Standing water can suffocate roots and trigger fungal disease.",
                when, stage_txt,
                ["Open field drains and clear bund outlets so water can leave quickly.",
                 "Harvest any mature or near-mature produce that can be picked before the rain.",
                 "Avoid applying fertiliser or pesticides just before heavy rain — it will wash away.",
                 "Secure nursery nets, stakes and stored produce; keep harvested grain under cover."],
                ["Do not irrigate or work in the field during heavy rain.", "Watch low-lying spots for water accumulation and keep livestock away from swollen drains."],
                ["Drain standing water from low spots as soon as it is safe; check for yellowing leaves and root rot.",
                 "Wait until leaves dry before any spray; note waterlogging patches in Crop Health."],
                f"Daily rainfall forecast ≥ 25 mm (peak {peak.get('rain_mm', 0):.0f} mm; High when ≥ 50 mm) or ≥ 85% rain probability with ≥ 12 mm.",
            )
        )

    # 2. Heat --------------------------------------------------------------------------------
    hot_days = [d for d in daily if (d.get("tmax") or 0) >= 35]
    if hot_days:
        peak = max(hot_days, key=lambda d: d.get("tmax") or 0)
        level = "High" if (peak.get("tmax") or 0) >= 38 else "Medium"
        advisories.append(
            _advisory(
                "heat", "High temperature stress", level,
                f"Maximum temperature is forecast to reach about {peak['tmax']:.0f}°C on {_fmt_day(peak['date'])}. Heat at flowering or fruit set causes flower drop and poor filling.",
                f"{_fmt_day(peak['date'])} ({peak['date']})" + (f" — {len(hot_days)} hot day(s) in the next 7 days" if len(hot_days) > 1 else ""),
                stage_txt,
                ["Irrigate lightly in the early morning or evening; avoid midday watering.",
                 "Spread mulch or crop residue to reduce soil evaporation.",
                 "Shift transplanting and nursery work to cooler hours; shade the nursery.",
                 "Avoid applying nitrogen just before a heat spell."],
                ["Do field work in the early morning; keep yourself and livestock hydrated.",
                 "Maintain light soil moisture at flowering and fruit or grain filling where water is available."],
                ["Check for flower drop, leaf rolling and pest build-up (thrips and mites favour hot, dry weather).",
                 "Give light irrigation if the soil is cracked; do not flood a heat-stressed field."],
                f"Daily maximum temperature forecast ≥ 35°C (High when ≥ 38°C); peak {peak['tmax']:.0f}°C.",
            )
        )

    # 3. Low temperature / cold ----------------------------------------------------------------
    cold_cut = 12 if water_need in ("high",) or crop_data and crop_data["slug"] in {"tomato", "chilli", "maize", "cotton", "rice", "groundnut", "soybean", "green_gram", "ragi"} else 10
    cold_days = [d for d in daily if (d.get("tmin") or 99) <= cold_cut]
    if cold_days:
        low = min(cold_days, key=lambda d: d.get("tmin") or 99)
        level = "High" if (low.get("tmin") or 0) <= 5 else ("Medium" if (low.get("tmin") or 0) <= cold_cut - 3 else "Low")
        advisories.append(
            _advisory(
                "cold", "Low temperature / cold wave risk", level,
                f"Minimum temperature may fall to about {low['tmin']:.0f}°C on {_fmt_day(low['date'])}. Cold stress can slow growth, damage seedlings and affect flowering in sensitive crops.",
                f"{_fmt_day(low['date'])} ({low['date']})", stage_txt,
                ["Cover nurseries with plastic or straw mulch and close side vents at night.",
                 "Give a light irrigation before a cold night — moist soil stays warmer than dry soil.",
                 "Harvest mature sensitive produce before the cold spell if practical."],
                ["Protect young seedlings and flowering crops; avoid irrigation during the coldest hours.",
                 "Use local frost-protection practices such as light evening irrigation or safe mulching."],
                ["Check for blackened leaf tips and damaged flowers; record affected area in Crop Health.",
                 "Remove severely damaged plant parts only after the cold spell ends."],
                f"Daily minimum temperature forecast ≤ {cold_cut}°C for this crop (High when ≤ 5°C); lowest {low['tmin']:.0f}°C.",
            )
        )

    # 4. Wind ---------------------------------------------------------------------------------
    wind_days = [d for d in daily if (d.get("wind_max") or 0) >= 25]
    if wind_days:
        peak = max(wind_days, key=lambda d: d.get("wind_max") or 0)
        level = "High" if (peak.get("wind_max") or 0) >= 40 else "Medium"
        advisories.append(
            _advisory(
                "wind", "Strong wind warning", level,
                f"Wind speed may reach about {peak['wind_max']:.0f} km/h on {_fmt_day(peak['date'])}. Strong winds can lodge tall crops, tear nursery nets and snap stakes.",
                f"{_fmt_day(peak['date'])} ({peak['date']})", stage_txt,
                ["Stake tall crops (tomato, chilli, banana, sugarcane) and check existing stakes and trellis wires.",
                 "Secure nursery shade nets and polytunnels; move loose items and harvested produce under cover.",
                 "Delay spraying — drift wastes the spray and can damage nearby crops."],
                ["Stay away from tall crops, trees and electrical poles during strong gusts.",
                 "Avoid light irrigation during peak wind hours."],
                ["Check for lodged plants and broken branches; prop up lodged cereals while the stems are still green if practical.",
                 "Record damage in Crop Health and consult your KVK if damage is widespread."],
                f"Daily maximum wind speed forecast ≥ 25 km/h (High when ≥ 40 km/h); peak {peak['wind_max']:.0f} km/h.",
            )
        )

    # 5. Excess humidity / fungal risk ---------------------------------------------------------
    hum_days = [d for d in daily if (d.get("humidity_mean") or 0) >= 85]
    if len(hum_days) >= 2:
        level = "High" if len(hum_days) >= 4 and (summary["avg_humidity"] >= 88) else "Medium"
        advisories.append(
            _advisory(
                "humidity", "Prolonged high humidity — fungal disease risk", level,
                f"Average humidity of about {summary['avg_humidity']:.0f}% is forecast for {len(hum_days)} of the next 7 days. Long leaf wetness helps blast, blight, rust and downy mildew spread.",
                f"{_fmt_day(hum_days[0]['date'])} onwards ({len(hum_days)} day(s) with mean humidity ≥ 85%)", stage_txt,
                ["Avoid overhead or sprinkler irrigation; water at the base in the morning.",
                 "Do not work in the field when leaves are wet — tools and hands spread spores.",
                 "Remove infected leaves and plants early (carry them out of the field).",
                 "Scout for new spots, powdery growth or water-soaked lesions every 2–3 days."],
                ["Keep the canopy open; avoid excess nitrogen that makes leaves soft and lush.",
                 "Note any sudden spread of lesions with photos and contact your KVK before spraying."],
                ["Check Crop Threat Intelligence for likely diseases at this stage.", "If lesions are spreading fast, get KVK advice the same day — fungal diseases can explode in humid weather."],
                f"Mean daily humidity forecast ≥ 85% on 2 or more days (High when ≥ 4 days and average ≥ 88%); average {summary['avg_humidity']:.0f}%.",
            )
        )

    # 6. Dry spell ------------------------------------------------------------------------------
    first5 = daily[:5]
    rain5 = sum((d.get("rain_mm") or 0) for d in first5)
    if rain5 <= 2.0 and summary["tmax_max"] >= 29:
        critical = bool(crop_data and das is not None and stage and any(k.lower() in stage.lower() for k in ("flower", "filling", "pod", "boll", "bulb", "tuber", "fruit", "panicle", "grain")))
        if water_need == "high" or critical:
            level = "High" if water_need == "high" else "Medium"
        else:
            level = "Medium"
        advisories.append(
            _advisory(
                "dry_spell", "Dry spell — moisture stress risk", level,
                f"Almost no rain (about {rain5:.1f} mm) is forecast for the next 5 days with maximum temperatures around {summary['tmax_max']:.0f}°C. Soil moisture will fall, especially on light soils.",
                f"{_fmt_day(first5[0]['date'])} to {_fmt_day(first5[-1]['date'])}", stage_txt,
                ["Check soil moisture at 15 cm depth before irrigating — irrigate critical stages first.",
                 "Mulch the root zone with crop residue to slow evaporation.", "Repair channels and remove weeds that compete for water."],
                ["Give light, frequent irrigation rather than heavy flooding, preferably early morning or evening.",
                 "Avoid nitrogen top-dressing on dry soil — it will not be used and may be lost."],
                ["After a long dry spell, give a light irrigation first and then a normal one; heavy watering on cracked soil causes runoff and root problems.",
                 "Watch for thrips, mites and aphids, which build up in dry weather."],
                f"Forecast rain ≤ 2 mm over the next 5 days and max temperature ≥ 29°C; rain sum {rain5:.1f} mm.",
            )
        )

    # 7. Sudden change ---------------------------------------------------------------------------
    for i in range(1, len(daily)):
        prev, cur = daily[i - 1], daily[i]
        if prev.get("tmax") is not None and cur.get("tmax") is not None and abs(cur["tmax"] - prev["tmax"]) >= 6:
            advisories.append(
                _advisory(
                    "sudden_change", "Sudden temperature swing", "Low",
                    f"Maximum temperature is forecast to change by {abs(cur['tmax'] - prev['tmax']):.0f}°C between {_fmt_day(prev['date'])} and {_fmt_day(cur['date'])}.",
                    f"{_fmt_day(cur['date'])} ({cur['date']})", stage_txt,
                    ["Hold fertiliser and spray operations for 24–48 hours.", "Check seedling nurseries and recently transplanted crops."],
                    ["Avoid stressing the crop with irrigation or field work during the swing."],
                    ["Scout for wilting, leaf curling or flower drop two days after the change."],
                    "Day-to-day change in forecast maximum temperature ≥ 6°C.",
                )
            )
            break

    order = {"High": 0, "Medium": 1, "Low": 2}
    advisories.sort(key=lambda a: (order.get(a["level"], 3), a["title"]))
    return advisories


ADVISORY_RULES = [
    "Heavy rain: daily rain ≥ 25 mm (Medium) or ≥ 50 mm (High), or ≥ 85% probability with ≥ 12 mm.",
    "Heat: daily maximum ≥ 35°C (Medium) or ≥ 38°C (High).",
    "Cold: daily minimum ≤ 10–12°C depending on the crop (High when ≤ 5°C).",
    "Wind: daily maximum ≥ 25 km/h (Medium) or ≥ 40 km/h (High).",
    "Humidity: mean ≥ 85% on 2+ days (High when 4+ days and average ≥ 88%).",
    "Dry spell: ≤ 2 mm rain over the next 5 days with max temperature ≥ 29°C.",
    "Sudden change: day-to-day maximum temperature change ≥ 6°C.",
]
