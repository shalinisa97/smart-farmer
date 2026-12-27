"""Explainable crop suitability engine.

Suitability is a transparent, weighted score (0-100) built from the crop requirement ranges in
`data/crop_data/crops_part*.json` and the farmer's inputs. Every point is traceable to a factor so
the farmer can see WHY a crop is recommended. When temperature or rainfall is not provided we use the
regional seasonal norm from `regions.json` and clearly mark it as an estimate.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from backend.services import data_loader

AREA_UNITS: dict[str, float] = {"acre": 1.0, "hectare": 2.47105, "bigha": 0.625, "guntha": 0.25}
AREA_UNIT_LABELS = {
    "acre": "acre",
    "hectare": "hectare",
    "bigha": "bigha (taken as ~0.625 acre)",
    "guntha": "guntha",
}

WEIGHTS = {
    "soil": 20,
    "ph": 10,
    "temperature": 18,
    "rainfall": 14,
    "water": 14,
    "season": 10,
    "location": 6,
    "preference": 8,
}

SOIL_LABELS = {
    "sandy": "Sandy soil",
    "sandy_loam": "Sandy loam",
    "loamy": "Loamy soil",
    "clay_loam": "Clay loam",
    "clay": "Clay (heavy)",
    "black": "Black (regur) soil",
    "red": "Red loam",
    "laterite": "Laterite",
}

SOIL_SIMILARITY: dict[str, dict[str, float]] = {
    "sandy": {"sandy_loam": 0.6, "loamy": 0.3, "red": 0.25, "laterite": 0.25},
    "sandy_loam": {"sandy": 0.6, "loamy": 0.7, "red": 0.5, "clay_loam": 0.4, "black": 0.3, "laterite": 0.2},
    "loamy": {"sandy_loam": 0.7, "clay_loam": 0.7, "sandy": 0.3, "clay": 0.35, "red": 0.5, "black": 0.45, "laterite": 0.25},
    "clay_loam": {"loamy": 0.7, "clay": 0.7, "black": 0.65, "sandy_loam": 0.4, "red": 0.35, "laterite": 0.2},
    "clay": {"clay_loam": 0.7, "black": 0.6, "loamy": 0.35, "red": 0.15},
    "black": {"clay": 0.6, "clay_loam": 0.65, "loamy": 0.45, "red": 0.3, "sandy_loam": 0.3},
    "red": {"sandy_loam": 0.5, "loamy": 0.5, "laterite": 0.6, "sandy": 0.25, "clay_loam": 0.35, "black": 0.3},
    "laterite": {"red": 0.6, "sandy": 0.25, "sandy_loam": 0.3, "loamy": 0.25},
}

SEASON_LABELS = {"kharif": "Kharif (monsoon)", "rabi": "Rabi (winter)", "zaid": "Zaid / summer"}
WATER_LABELS = {"low": "Low", "medium": "Medium", "high": "High"}
AVAILABILITY_LABELS = {
    "abundant": "Assured water all year",
    "moderate": "Sufficient for 1–2 irrigations",
    "limited": "Limited / protective irrigation only",
    "rainfed": "Rainfed only",
}
IRRIGATION_LABELS = {
    "drip": "Drip",
    "sprinkler": "Sprinkler",
    "flood": "Flood / canal",
    "furrow": "Furrow / channel",
    "rainfed": "Rainfed (no irrigation)",
}
CATEGORY_PREFERENCE_SYNONYMS = {
    "cereals": "Cereal",
    "cereal": "Cereal",
    "pulses": "Pulse",
    "pulse": "Pulse",
    "oilseeds": "Oilseed",
    "oilseed": "Oilseed",
    "vegetables": "Vegetable",
    "vegetable": "Vegetable",
    "cash crops": "Cash Crop",
    "cash crop": "Cash Crop",
}


def to_acres(area: float | None, unit: str | None) -> float | None:
    if area is None:
        return None
    return round(float(area) * AREA_UNITS.get(unit or "acre", 1.0), 4)


def get_region(state: str | None) -> dict | None:
    if not state:
        return None
    return data_loader.states_by_name().get(state)


def region_season_norm(state: str | None, season: str | None) -> dict | None:
    region = get_region(state)
    if not region or season not in region["climate"]:
        return None
    climate = region["climate"][season]
    return {"rainfall_mm": climate["rain"], "temperature_c": climate["temp"], "state": state, "season": season}


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _suitability_label(score: float) -> str:
    if score >= 80:
        return "Highly suitable"
    if score >= 65:
        return "Suitable"
    if score >= 50:
        return "Moderately suitable"
    return "Low suitability"


def _factor(key: str, label: str, score: float, maximum: float, status: str, note: str, estimated: bool = False) -> dict:
    return {
        "key": key,
        "label": label,
        "score": round(score, 1),
        "max": maximum,
        "status": status,  # favourable | partial | unfavourable | unknown | estimated
        "note": note,
        "estimated": estimated,
    }


def _score_crop(crop: dict, inputs: dict, ref_date: date) -> dict:
    state = inputs.get("state")
    season = inputs.get("season")
    soil = inputs.get("soil_type")
    soil_ph = inputs.get("soil_ph")
    area = inputs.get("land_area")
    unit = inputs.get("area_unit") or "acre"
    availability = inputs.get("water_availability")
    method = inputs.get("irrigation_method")
    preference = (inputs.get("crop_preference") or "").strip()

    region = get_region(state)
    norm = region_season_norm(state, season)

    factors: list[dict] = []
    favourable: list[str] = []
    limiting: list[str] = []
    estimated_fields: list[str] = []

    # 1. Soil texture ---------------------------------------------------------------
    soil_sim = 0.0
    listed = crop["soil_types"]
    listed_labels = ", ".join(SOIL_LABELS.get(s, s).lower() for s in listed)
    if soil in listed:
        soil_sim = 1.0
        note = f"{SOIL_LABELS.get(soil, soil)} is directly listed as suitable for {crop['name']}."
        status = "favourable"
        favourable.append(note)
    else:
        soil_sim = max((SOIL_SIMILARITY.get(soil, {}).get(s, 0.0) for s in listed), default=0.0)
        if soil_sim >= 0.55:
            note = (
                f"{SOIL_LABELS.get(soil, soil)} is not a primary soil for {crop['name']}, but it is close to "
                f"suitable textures ({listed_labels}); it can work with organic matter and careful water management."
            )
            status = "partial"
            limiting.append(note)
        elif soil_sim >= 0.3:
            note = (
                f"{SOIL_LABELS.get(soil, soil)} is only partly similar to the soils {crop['name']} prefers "
                f"({listed_labels}). Yield may be lower unless the soil is improved."
            )
            status = "partial"
            limiting.append(note)
        else:
            note = (
                f"{SOIL_LABELS.get(soil, soil)} is quite different from the soils {crop['name']} prefers "
                f"({listed_labels}). This is a significant limitation."
            )
            status = "unfavourable"
            limiting.append(note)
    factors.append(_factor("soil", "Soil type", WEIGHTS["soil"] * soil_sim, WEIGHTS["soil"], status, note))

    # 2. Soil pH ---------------------------------------------------------------------
    ph_min, ph_max = crop["ph_min"], crop["ph_max"]
    if soil_ph is None:
        ph_score = WEIGHTS["ph"] * 0.6
        note = (
            f"Soil pH was not provided, so pH is scored neutrally. {crop['name']} prefers pH {ph_min}–{ph_max}; "
            "a soil test will make this score more precise."
        )
        factors.append(_factor("ph", "Soil pH", ph_score, WEIGHTS["ph"], "unknown", note))
        limiting.append("Soil pH not provided — get a soil test to confirm suitability.")
    else:
        ph = float(soil_ph)
        if ph_min <= ph <= ph_max:
            ph_score = WEIGHTS["ph"]
            status = "favourable"
            note = f"Soil pH {ph:g} is inside the comfortable range of {ph_min}–{ph_max} for {crop['name']}."
            favourable.append(note)
        elif ph < ph_min:
            diff = ph_min - ph
            ph_score = WEIGHTS["ph"] * (0.6 if diff <= 0.5 else 0.3 if diff <= 1.0 else 0.0)
            status = "partial" if diff <= 1.0 else "unfavourable"
            note = (
                f"Soil pH {ph:g} is below the preferred range {ph_min}–{ph_max}. Acidic soils may need liming "
                "(based on a soil test) and the crop may underperform without correction."
            )
            limiting.append(note)
        else:
            diff = ph - ph_max
            ph_score = WEIGHTS["ph"] * (0.6 if diff <= 0.5 else 0.3 if diff <= 1.0 else 0.0)
            status = "partial" if diff <= 1.0 else "unfavourable"
            note = (
                f"Soil pH {ph:g} is above the preferred range {ph_min}–{ph_max}. Alkaline soils can be managed with "
                "organic matter and gypsum where a soil test recommends it; some nutrients may stay less available."
            )
            limiting.append(note)
        factors.append(_factor("ph", "Soil pH", ph_score, WEIGHTS["ph"], status, note))

    # 3. Temperature -----------------------------------------------------------------
    temp = inputs.get("temperature_c")
    temp_estimated = temp is None
    if temp_estimated and norm:
        temp_eff = norm["temperature_c"]
        estimated_fields.append("temperature")
    elif temp_estimated:
        temp_eff = None
    else:
        temp_eff = float(temp)
    tmin, tmax = crop["temp_min_c"], crop["temp_max_c"]
    if temp_eff is None:
        temp_score = WEIGHTS["temperature"] * 0.6
        note = "Temperature was not provided and no regional estimate is available, so this factor is scored neutrally."
        factors.append(_factor("temperature", "Temperature", temp_score, WEIGHTS["temperature"], "unknown", note))
    else:
        if tmin <= temp_eff <= tmax:
            temp_score = WEIGHTS["temperature"]
            status = "estimated" if temp_estimated else "favourable"
            relation = "is inside" if not temp_estimated else "matches"
        elif temp_eff < tmin:
            gap = tmin - temp_eff
            temp_score = WEIGHTS["temperature"] * (0.65 if gap <= 3 else 0.3 if gap <= 6 else 0.0)
            status = "estimated" if temp_estimated else ("partial" if gap <= 6 else "unfavourable")
            relation = f"is about {gap:.0f}°C below the preferred range"
            limiting.append(f"Temperature ({'estimated ' if temp_estimated else ''}{temp_eff:g}°C) {relation} for {crop['name']}.")
        else:
            gap = temp_eff - tmax
            temp_score = WEIGHTS["temperature"] * (0.65 if gap <= 3 else 0.3 if gap <= 6 else 0.0)
            status = "estimated" if temp_estimated else ("partial" if gap <= 6 else "unfavourable")
            relation = f"is about {gap:.0f}°C above the preferred range"
            limiting.append(f"Temperature ({'estimated ' if temp_estimated else ''}{temp_eff:g}°C) {relation} for {crop['name']}.")
        if not temp_estimated and status == "favourable":
            favourable.append(f"Temperature {temp_eff:g}°C is within the {tmin}–{tmax}°C range {crop['name']} prefers.")
        if temp_estimated:
            note = (
                f"Estimated from the regional {season} mean for {state} (~{temp_eff:g}°C). {crop['name']} prefers "
                f"{tmin}–{tmax}°C, and the regional mean {relation}."
            )
        else:
            note = (
                f"Entered temperature {temp_eff:g}°C {relation} {crop['name']}'s preferred range of {tmin}–{tmax}°C."
            )
        factors.append(_factor("temperature", "Temperature", temp_score, WEIGHTS["temperature"], status, note, temp_estimated))

    # 4. Rainfall ----------------------------------------------------------------------
    rain = inputs.get("expected_rainfall_mm")
    rain_estimated = rain is None
    if rain_estimated and norm:
        rain_eff = norm["rainfall_mm"]
        estimated_fields.append("rainfall")
    elif rain_estimated:
        rain_eff = None
    else:
        rain_eff = float(rain)
    rmin, rmax = crop["rainfall_min_mm"], crop["rainfall_max_mm"]
    if rain_eff is None:
        rain_score = WEIGHTS["rainfall"] * 0.6
        note = "Rainfall was not provided and no regional estimate is available, so this factor is scored neutrally."
        factors.append(_factor("rainfall", "Rainfall", rain_score, WEIGHTS["rainfall"], "unknown", note))
    else:
        if rmin <= rain_eff <= rmax:
            rain_score = WEIGHTS["rainfall"]
            status = "estimated" if rain_estimated else "favourable"
            relation = "is within" if not rain_estimated else "matches"
        elif rain_eff < rmin:
            ratio = _clamp(rain_eff / max(rmin, 1), 0.0, 1.0)
            rain_score = WEIGHTS["rainfall"] * (ratio ** 1.4)
            status = "estimated" if rain_estimated else ("partial" if ratio >= 0.6 else "unfavourable")
            relation = f"is below the {rmin}–{rmax} mm range"
            if not rain_estimated:
                limiting.append(f"Expected rainfall ({rain_eff:g} mm) is below the {rmin}–{rmax} mm range for {crop['name']}.")
        else:
            excess = _clamp((rain_eff - rmax) / max(rmax, 1), 0.0, 1.0)
            rain_score = WEIGHTS["rainfall"] * (1 - 0.45 * excess)
            status = "estimated" if rain_estimated else "partial"
            relation = f"is above the {rmin}–{rmax} mm range"
            if not rain_estimated:
                limiting.append(f"Expected rainfall ({rain_eff:g} mm) exceeds the {rmin}–{rmax} mm range — ensure good drainage.")
        if not rain_estimated and status == "favourable":
            favourable.append(f"Expected rainfall ({rain_eff:g} mm) fits the {rmin}–{rmax} mm range for {crop['name']}.")
        prefix = f"Estimated from the regional {season} norm for {state}" if rain_estimated else "Entered"
        note = (
            f"{prefix} rainfall of ~{rain_eff:g} mm {relation} ({rmin}–{rmax} mm). "
            + ("Confirm with the current season's IMD forecast." if rain_estimated else "")
        ).strip()
        factors.append(_factor("rainfall", "Rainfall", max(0.0, rain_score), WEIGHTS["rainfall"], status, note, rain_estimated))

    # 5. Water availability & irrigation ------------------------------------------------
    need = {"low": 0.35, "medium": 0.6, "high": 0.82}[crop["water_requirement"]]
    base_supply = {"abundant": 0.9, "moderate": 0.65, "limited": 0.4, "rainfed": 0.1}.get(availability, 0.4)
    method_bonus = {"drip": 0.15, "sprinkler": 0.1, "flood": 0.1, "furrow": 0.08, "rainfed": 0.0}.get(method, 0.0)
    is_rainfed = availability == "rainfed" or method == "rainfed"
    if is_rainfed:
        base_supply, method_bonus = 0.1, 0.0
    rain_eff_for_supply = rain_eff if rain_eff is not None else 0
    rain_contrib = _clamp(rain_eff_for_supply / max(rmax, 400), 0.0, 1.0) * 0.4
    supply = base_supply + method_bonus + rain_contrib
    ratio = _clamp(supply / need, 0.0, 1.0)
    water_score = WEIGHTS["water"] * ratio
    if ratio >= 0.92:
        w_status = "favourable"
        w_note = (
            f"{crop['name']} has a {WATER_LABELS[crop['water_requirement']].lower()} water requirement, and your "
            f"water situation ({AVAILABILITY_LABELS.get(availability, availability)}"
            f"{', ' + IRRIGATION_LABELS.get(method, method) if method and not is_rainfed else ''}) looks adequate."
        )
        favourable.append(f"Water availability looks adequate for {crop['name']}'s {WATER_LABELS[crop['water_requirement']].lower()} water need.")
    elif ratio >= 0.62:
        w_status = "partial"
        w_note = (
            f"{crop['name']} has a {WATER_LABELS[crop['water_requirement']].lower()} water requirement. Your "
            f"availability ({AVAILABILITY_LABELS.get(availability, availability)}) covers it only partly — plan to "
            f"irrigate at critical stages: {', '.join(crop['irrigation_critical'])}."
        )
        limiting.append(f"Water supply is only partly sufficient for {crop['name']}; critical stages need irrigation.")
    else:
        w_status = "unfavourable"
        w_note = (
            f"{crop['name']} has a {WATER_LABELS[crop['water_requirement']].lower()} water requirement, which is too "
            f"high for your water situation ({AVAILABILITY_LABELS.get(availability, availability)}). "
            f"Critical stages needing water: {', '.join(crop['irrigation_critical'])}."
        )
        limiting.append(f"Water shortage is a major risk: {crop['name']} needs {WATER_LABELS[crop['water_requirement']].lower()} water at {', '.join(crop['irrigation_critical'][:3])}.")
    factors.append(_factor("water", "Water availability & irrigation", water_score, WEIGHTS["water"], w_status, w_note))

    # 6. Season -------------------------------------------------------------------------
    if season in crop["seasons"]:
        season_score = WEIGHTS["season"]
        s_status = "favourable"
        s_note = f"{crop['name']} is normally grown in {SEASON_LABELS[season]}. Sowing window: {crop['sowing_window']}."
        favourable.append(f"{SEASON_LABELS[season]} is a normal season for {crop['name']}.")
    else:
        season_score = WEIGHTS["season"] * 0.2
        s_status = "unfavourable"
        usual = ", ".join(SEASON_LABELS[s] for s in crop["seasons"])
        s_note = (
            f"{crop['name']} is usually grown in {usual}, not {SEASON_LABELS.get(season, season)}. "
            "Off-season growing is possible only in specific areas with irrigation and favourable weather — confirm locally."
        )
        limiting.append(f"Season mismatch: {crop['name']} is usually a {usual} crop.")
    factors.append(_factor("season", "Season", season_score, WEIGHTS["season"], s_status, s_note))

    # 7. Location / state ---------------------------------------------------------------
    if state in crop["states"]:
        loc_score = WEIGHTS["location"]
        loc_status = "favourable"
        loc_note = f"{state} is among the major producing states for {crop['name']} in our knowledge base."
        favourable.append(f"{crop['name']} is widely grown in {state}.")
    else:
        loc_score = WEIGHTS["location"] * 0.3
        loc_status = "partial"
        loc_note = (
            f"{state or 'Your state'} is not listed among the main producing states for {crop['name']} "
            f"({', '.join(crop['states'][:5])}, …). It can still grow locally — check with your KVK for variety and "
            "disease experience in your district."
        )
        limiting.append(f"{state or 'Your state'} is outside the main growing belt listed for {crop['name']}; local performance may vary.")
    factors.append(_factor("location", "Location suitability", loc_score, WEIGHTS["location"], loc_status, loc_note))

    # 8. Crop preference bonus -----------------------------------------------------------
    pref_match = False
    if preference and preference.lower() not in ("any", "no preference"):
        pref_key = preference.lower()
        wanted = CATEGORY_PREFERENCE_SYNONYMS.get(pref_key, preference)
        if wanted.lower() == crop["category"].lower() or wanted.lower() in {
            crop["name"].lower(),
            crop["commodity"].lower(),
            crop["slug"].lower(),
        }:
            pref_match = True
    pref_score = WEIGHTS["preference"] if pref_match else 0.0
    if preference and preference.lower() not in ("any", "no preference"):
        pref_note = (
            f"Matches your preference for {preference}." if pref_match else f"Not in your preferred group ({preference}) — no bonus, no penalty."
        )
        factors.append(_factor("preference", "Crop preference", pref_score, WEIGHTS["preference"], "favourable" if pref_match else "partial", pref_note))
        if pref_match:
            favourable.append(pref_note)
    else:
        factors.append(_factor("preference", "Crop preference", 0, 0, "unknown", "No preference given — this factor is not used."))

    total = sum(f["score"] for f in factors if f["max"] > 0)
    score = int(round(_clamp(total, 0, 100)))
    label = _suitability_label(score)

    # ---- context-aware risks & explanation --------------------------------------------
    risks = list(crop["risks"])
    if availability == "rainfed" and crop["water_requirement"] == "high":
        risks.insert(0, "Your farm is rainfed while this crop has a high water requirement — only choose it if you have assured rainfall and a plan for critical-stage irrigation.")
    if is_rainfed and crop["water_requirement"] == "medium":
        risks.insert(0, "With rainfed water availability, yield depends on timely rain; plan protective irrigation at critical stages if possible.")
    if season not in crop["seasons"]:
        risks.insert(0, f"Off-season growing ({SEASON_LABELS.get(season, season)}): temperature and pest pressure may differ from the normal season.")
    if soil_ph is not None and not (ph_min <= float(soil_ph) <= ph_max):
        risks.insert(0, f"Soil pH {float(soil_ph):g} is outside the preferred {ph_min}–{ph_max} range — get a soil test and correct before sowing.")

    area_acres = to_acres(area, unit) if area else None
    cost_min = crop["input_cost_min"] * area_acres if area_acres else None
    cost_max = crop["input_cost_max"] * area_acres if area_acres else None

    # Why text
    top_pos = sorted([f for f in factors if f["max"] > 0 and f["status"] in ("favourable", "estimated")], key=lambda x: -(x["score"] / x["max"]))[:3]
    positives_txt = "; ".join(f"{f['label'].lower()} ({f['score']:.0f}/{f['max']})" for f in top_pos) or "no strong favourable factor"
    limit_txt = ""
    strong_limits = [f for f in factors if f["max"] > 0 and f["status"] in ("unfavourable", "partial") and f["score"] / f["max"] < 0.65]
    if strong_limits:
        limit_txt = " Main limitations: " + "; ".join(f"{f['label'].lower()} ({f['score']:.0f}/{f['max']})" for f in strong_limits[:2]) + "."
    why = (
        f"{crop['name']} scores {score}/100 ({label.lower()}). Strongest matches: {positives_txt}.{limit_txt}"
    )
    if estimated_fields:
        why += " Some inputs were estimated from regional seasonal norms and are marked in the breakdown."

    confidence = "High" if not estimated_fields else ("Medium" if len(estimated_fields) == 1 else "Low")
    if confidence == "High" and soil_ph is None:
        confidence = "Medium"

    return {
        "slug": crop["slug"],
        "name": crop["name"],
        "local_names": crop["local_names"],
        "category": crop["category"],
        "commodity": crop["commodity"],
        "default_variety": crop["default_variety"],
        "image": crop["image"],
        "description": crop["description"],
        "score": score,
        "label": label,
        "why": why,
        "factors": factors,
        "favourable_points": favourable,
        "limiting_points": limiting,
        "risks": risks[:6],
        "requirement_summary": {
            "soil_types": [SOIL_LABELS.get(s, s) for s in crop["soil_types"]],
            "ph_range": f"{crop['ph_min']}–{crop['ph_max']}",
            "temperature_c": f"{crop['temp_min_c']}–{crop['temp_max_c']}°C",
            "rainfall_mm": f"{crop['rainfall_min_mm']}–{crop['rainfall_max_mm']} mm",
            "water_requirement": WATER_LABELS[crop["water_requirement"]],
            "irrigation_critical": crop["irrigation_critical"],
            "duration_days": f"{crop['duration_min_days']}–{crop['duration_max_days']} days",
            "seasons": [SEASON_LABELS[s] for s in crop["seasons"]],
            "sowing_window": crop["sowing_window"],
            "harvest_window": crop["harvest_window"],
        },
        "estimated_inputs": estimated_fields,
        "confidence": confidence,
        "cost_estimate": {
            "per_acre_min": crop["input_cost_min"],
            "per_acre_max": crop["input_cost_max"],
            "area_acres": area_acres,
            "area_unit_used": unit if not area else AREA_UNIT_LABELS.get(unit, unit),
            "total_min": round(cost_min) if cost_min else None,
            "total_max": round(cost_max) if cost_max else None,
            "note": "Broad indicative range from the knowledge base (seed, fertiliser, labour, irrigation and protection). Actual costs vary by method, wages and input prices." + (
                " Bigha is taken as ~0.625 acre; it varies by state." if unit == "bigha" else ""
            ),
        },
        "yield_estimate": {
            "per_acre_min": crop["yield_min"],
            "per_acre_max": crop["yield_max"],
            "note": crop["yield_note"],
        },
        "harvest_if_sown_today": {
            "earliest": (ref_date + timedelta(days=crop["duration_min_days"])).isoformat(),
            "latest": (ref_date + timedelta(days=crop["duration_max_days"])).isoformat(),
            "note": "Indicative only. Actual harvest depends on variety, sowing date and weather.",
        },
    }


def recommend(inputs: dict, top_n: int = 5, ref_date: date | None = None) -> dict:
    ref_date = ref_date or date.today()
    scored = [_score_crop(c, inputs, ref_date) for c in data_loader.crops()]
    scored.sort(key=lambda x: (-x["score"], x["name"]))
    effective = dict(inputs)
    estimated: list[str] = []
    norm = region_season_norm(inputs.get("state"), inputs.get("season"))
    if inputs.get("temperature_c") is None and norm:
        effective["temperature_c"] = norm["temperature_c"]
        estimated.append("temperature")
    if inputs.get("expected_rainfall_mm") is None and norm:
        effective["expected_rainfall_mm"] = norm["rainfall_mm"]
        estimated.append("rainfall")

    return {
        "inputs": inputs,
        "effective_inputs": effective,
        "estimated_inputs": estimated,
        "region_norm": norm,
        "top": scored[:top_n],
        "all": scored,
        "count": len(scored),
        "weights": WEIGHTS,
        "methodology": (
            "Suitability score (0–100) = soil type (20) + soil pH (10) + temperature (18) + rainfall (14) + "
            "water availability & irrigation (14) + season (10) + location (6) + crop preference bonus (8). "
            "Scores are estimates built from the requirement ranges in the Smart Farmer crop knowledge base "
            "and the conditions you entered. They are a starting point for planning, not a guarantee of yield."
        ),
        "disclaimer": (
            "Do not treat GPS location or this score as a soil test. Soil type, pH and nutrients should be confirmed "
            "with a soil test from your KVK or agriculture department. Local experience and expert advice matter."
        ),
        "top_pick": scored[0]["slug"] if scored else None,
        "generated_at": None,
    }


def compare(crop_slugs: list[str], inputs: dict, ref_date: date | None = None) -> list[dict]:
    ref_date = ref_date or date.today()
    by_slug = data_loader.crops_by_slug()
    out = []
    for slug in crop_slugs:
        crop = by_slug.get(slug)
        if not crop:
            continue
        item = _score_crop(crop, inputs, ref_date)
        out.append(item)
    out.sort(key=lambda x: -x["score"])
    return out
