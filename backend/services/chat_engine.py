"""Deterministic, grounded answer engine for the Smart Farmer agriculture chatbot.

Every domain answer is built from (a) passages retrieved from the JSON knowledge base with BM25 and
(b) the user's own app context (farm, crops, weather, threat risk, market prices). When an LLM key
is configured, `chat_service` sends the same passages and context to the LLM instead and falls back
to these answers on any failure. The pesticide-safety refusal and off-topic redirect are always
handled here, before any LLM call.
"""
from __future__ import annotations

import re
from datetime import timedelta

from sqlalchemy.orm import Session

from backend.models import Farm, FarmerCrop, FarmingTask, User
from backend.services import chat_corpus as cc
from backend.services import data_loader
from backend.utils.time import today_ist

GREET_RE = re.compile(r"^\s*(hi+|hii+|hello+|hey+|namaste|namaskar|namaskaar|vanakkam|namaskara|good\s+(morning|afternoon|evening)|hola)\b")
THANKS_RE = re.compile(r"\b(thanks|thank you|thankyou|dhanyavad|dhanyavaad|shukriya|dhanyawad)\b")
BYE_RE = re.compile(r"^\s*(bye+|goodbye|see you|good night|shubh ratri|alvida)\b")
STATUS_RE = re.compile(r"\b(what should i do|what to do|this week|next step|next steps|my crop status|how is my crop|mera crop|meri fasal|kya karu|kya karun|ab kya|aaj kya|is hafte|this stage|current stage|what stage)\b")
SELECT_RE = re.compile(r"\b(which crop|what crop|which crops|what crops|what should i (grow|sow|plant)|which crop should|best crop|crop selection|suitable crop|recommend\w* crop|crop recommend\w*|what to grow|what can i grow|kya lagaye|kya lagau|kaun si fasal|kaunsi fasal|konsi fasal|kaun sa crop|which crop is best|grow in my|sow in my|ugana|boona|kya boye|which crop for|best crop for)\b")
WEATHER_RE = re.compile(r"\b(weather|rain|rains|raining|rainfall|forecast|temperature|temp|humidity|wind|monsoon|mausam|barish|baarish|garmi|thand|sardi|heatwave|heat wave|frost|cold wave|drizzle|precipitation|will it rain|kya barish|kitni barish)\b")
MARKET_RE = re.compile(r"\b(price|prices|rate|rates|mandi|market|bhav|daam|modal|arrival|arrivals|msp|bech|bechna|sell|selling|sale|profit|munafa|wholesale)\b")
FORECAST_RE = re.compile(r"\b(forecast|predict\w*|expected|future|agle hafte|next week|next month|next 2 weeks|tomorrow|badhega|girega|rise|fall|increase|decrease)\b")
SELLING_RE = re.compile(r"\b(should i sell|sell now|sell today|hold or sell|wait or sell|bech du|bech doon|bechna chahiye|bechun|wait karna|kya bechu|kab bechu|kab sell|when to sell|good time to sell|selling decision|sell or wait|hold or sell|bechun ya ruku)\b")
PEST_RE = re.compile(r"\b(pest|pests|insect|insects|disease|diseases|symptom|symptoms|what is wrong|why is my|why are my|spots?|blight|rust|wilt|wilting|borer|worm|worms|caterpillar|aphid|aphids|whitefly|thrips|mites?|curl|curling|rot|mildew|fungus|fungal|virus|viral|damage|damaged|holes|yellow|yellowing|pale|browning|dying|drying|keeda|keede|kide|bimari|bimaari|rog|poka|patti|pattiyan|peele|suk|sukha|murajha|control|treat|manage|cure|ilaj)\b")
GUIDE_RE = re.compile(r"\b(how to grow|how to cultivate|how do i grow|how to plant|how to sow|cultivation|growing|sowing|sow|seed rate|seed treatment|seed selection|spacing|irrigation|fertilizer|fertiliser|urea|dap|npk|nutrient|weeding|weed|harvest|harvesting|storage|store|variety|varieties|duration|nursery|transplant|growth stage|stages|land preparation|soil preparation|when to sow|when to plant|when to harvest|how many days|how much seed|how much water|how much (fertilizer|fertiliser|urea|npk|dap)|kab boye|kab boyna|kab lagaye|kab lagana|kaise ugaye|kaise boye|kaise lagaye|kab katayi|kitne din|kitna paani|kitna khad|kaun si kism|variety kaun|seed kitna)\b")
SOIL_RE = re.compile(r"\b(soil test|soil testing|soil health|soil ph|acidic|alkaline|saline|organic matter|organic carbon|mitti|soil type|soil)\b")
SUPPORT_RE = re.compile(r"\b(scheme|schemes|subsidy|subsidies|loan|loans|insurance|pm-kisan|pm kisan|kisan samman|government|govt|yojana|yojna|financial help|credit|kcc|kisan credit|sarkari|sarkar|compensation|relief|pension|fpo|farmer producer)\b")
FOLLOWUP_RE = re.compile(r"\b(more|details?|elaborate|explain|why|how so|tell me more|aur batao|aur bata|thoda aur|iska|uska|same|also|and)\b")


# ---------------------------------------------------------------------------------------------
# Context loading
# ---------------------------------------------------------------------------------------------
def load_context(db: Session, user: User) -> dict:
    from backend.services import weather_context, weather_service
    from backend.services.crop_stages import stage_for_das, stage_progress

    ctx: dict = {"user": user, "farm": None, "crops": [], "weather": None, "weather_summary": {}}
    farm = db.query(Farm).filter(Farm.user_id == user.id).first()
    ctx["farm"] = farm
    if farm is None:
        return ctx
    crops_by_slug = data_loader.crops_by_slug()
    fcrops = (
        db.query(FarmerCrop)
        .filter(FarmerCrop.user_id == user.id, FarmerCrop.status == "active")
        .order_by(FarmerCrop.id.asc())
        .all()
    )
    forecast = None
    try:
        forecast = weather_context.get_cached_forecast(db, farm, fallback_state=user.state, persist=False)
    except Exception:
        forecast = None
    ctx["weather"] = forecast
    ctx["weather_summary"] = weather_service.summarise(forecast) if forecast else {}
    today = today_ist()
    for fc in fcrops:
        crop = fc.crop
        cd = crops_by_slug.get(crop.slug) if crop else {}
        das = (today - fc.sowing_date).days if fc.sowing_date else None
        stage = stage_for_das(cd, das) if cd else None
        tasks = (
            db.query(FarmingTask)
            .filter(FarmingTask.farmer_crop_id == fc.id, FarmingTask.status == "pending")
            .order_by(FarmingTask.due_date.asc())
            .limit(4)
            .all()
        )
        ctx["crops"].append(
            {
                "farmer_crop_id": fc.id,
                "slug": crop.slug if crop else None,
                "name": crop.name if crop else None,
                "short_name": cc.short_crop_name(cd) if cd else (crop.name if crop else "Crop"),
                "crop": cd,
                "variety": fc.variety,
                "sowing_date": fc.sowing_date.isoformat() if fc.sowing_date else None,
                "das": das,
                "stage": stage["name"] if stage else None,
                "progress": stage_progress(cd, das) if cd else None,
                "tasks": tasks,
            }
        )
    return ctx


def market_config_for_crop(slug: str | None) -> dict | None:
    if not slug:
        return None
    for c in data_loader.market_config()["commodities"]:
        if c["crop_slug"] == slug:
            return c
    return None


def primary_ctx_crop(ctx: dict, slug: str | None = None) -> dict | None:
    if slug:
        for c in ctx["crops"]:
            if c["slug"] == slug:
                return c
    return ctx["crops"][0] if ctx["crops"] else None


def _focus(crop=None, commodity=None, market=None, threat=None, intent=None, last_message=None) -> dict:
    return {
        "crop": crop,
        "commodity": commodity,
        "market": market,
        "threat": threat,
        "intent": intent,
        "last_message": last_message,
    }


def _merge_focus(prev: dict, updates: dict) -> dict:
    out = dict(prev or {})
    for k, v in updates.items():
        if v not in (None, ""):
            out[k] = v
    return out


# ---------------------------------------------------------------------------------------------
# Intent detection
# ---------------------------------------------------------------------------------------------
def detect_intent(text: str, ent: dict, ctx: dict) -> str:
    t = (text or "").lower()
    tokens = cc.tokenize(text)
    if GREET_RE.search(t) and len(tokens) <= 4:
        return "greeting"
    if THANKS_RE.search(t) and len(tokens) <= 6 and not (MARKET_RE.search(t) or PEST_RE.search(t) or WEATHER_RE.search(t)):
        return "thanks"
    if BYE_RE.search(t) and len(tokens) <= 5:
        return "bye"
    if STATUS_RE.search(t):
        return "status"
    if SELECT_RE.search(t):
        return "crop_selection"
    weather_words = r"\brain|barish|baarish|rainfall|weather|mausam|temperature|temp|humidity|wind|monsoon|garmi|thand|sardi|heatwave|heat wave|frost|drizzle|precipitation|barish|kitni barish"
    if WEATHER_RE.search(t) and not (
        (MARKET_RE.search(t) or (ent.get("market") and ent.get("crop")))
        and not re.search(weather_words, t)
        and (ent.get("crop") or ent.get("market") or re.search(r"\b(price|rate|bhav|daam|mandi|market|commodity|crop)\b", t))
    ):
        return "weather"
    if SELLING_RE.search(t):
        return "selling"
    if MARKET_RE.search(t) or (FORECAST_RE.search(t) and ent.get("crop")):
        if FORECAST_RE.search(t) and not re.search(r"\b(current|today|today's|aaj|aaj ka|live|now|abhi)\b", t):
            return "forecast"
        return "market"
    if FORECAST_RE.search(t) and re.search(r"\b(price|rate|bhav|daam|mandi|market)\b", t):
        return "forecast"
    if ent.get("threat") or PEST_RE.search(t):
        return "pest"
    if SUPPORT_RE.search(t):
        return "support"
    if SOIL_RE.search(t) and not (ent.get("crop") and GUIDE_RE.search(t)):
        return "soil"
    if GUIDE_RE.search(t):
        return "guide"
    return "general"


# ---------------------------------------------------------------------------------------------
# Handlers
# ---------------------------------------------------------------------------------------------
def _result(intent: str, reply: str, sources: list[dict] | None = None, passages: list[dict] | None = None,
            focus: dict | None = None, refused: bool = False, off_topic: bool = False) -> dict:
    return {
        "intent": intent,
        "reply": reply,
        "sources": cc.dedupe_sources(sources or []),
        "passages": passages or [],
        "focus": focus or {},
        "safety": {"pesticide_refused": refused, "off_topic": off_topic},
    }


def handle_greeting(message: str, ctx: dict) -> dict:
    name = (ctx["user"].full_name or "").split(" ")[0]
    crops = ctx["crops"]
    lines = [f"Namaste {name}! I am your Smart Farmer agriculture assistant."]
    if crops:
        c = crops[0]
        stage_txt = f", currently at day {c['das']} ({c['stage']})" if c["das"] is not None and c["stage"] else ""
        lines.append(f"I can see your **{c['short_name']}** crop{stage_txt}.")
    elif ctx["farm"] is not None:
        lines.append("Your farm profile is set up, but no active crop is selected yet.")
    lines.append(
        "Ask me about crop selection, sowing and cultivation steps, weather and advisories, pests and diseases, "
        "mandi prices, price forecasts or selling decisions. I only answer farming and agriculture questions, and I never "
        "recommend pesticide products or doses."
    )
    return _result("greeting", "\n".join(lines), focus=_focus())


def handle_thanks(message: str, ctx: dict) -> dict:
    return _result("thanks", "You're welcome! Ask me anytime about your crops, weather, pests or market prices. Happy farming. 🌱", focus=_focus())


def handle_bye(message: str, ctx: dict) -> dict:
    return _result("bye", "Goodbye! Take care and good luck with your crop. Come back whenever you need farming guidance.", focus=_focus())


def handle_refusal(db: Session, user: User, message: str, ent: dict, ctx: dict, hist_focus: dict) -> dict:
    """Refuse pesticide product recommendations and chemical doses; still give safe IPM guidance."""
    idx = cc.get_index()
    crop = ent.get("crop") or (hist_focus.get("crop") if not ent.get("crop") else None)
    threat_code = ent.get("threat")
    passages: list[dict] = []
    results = idx.search(message + (" " + crop if crop else ""), top_k=5, crop=crop, types=("threat",), include_generic=True)
    seen = set()
    if threat_code:
        for score, doc in idx.search(threat_code.replace("_", " "), top_k=3, types=("threat",)):
            if doc.get("threat_code") == threat_code and doc["id"] not in seen:
                passages.append(doc)
                seen.add(doc["id"])
    for score, doc in results[:2]:
        if doc["id"] not in seen and (score >= 1.2 or threat_code):
            passages.append(doc)
            seen.add(doc["id"])
    for score, doc in idx.search(message, top_k=3, types=("knowledge",)):
        if doc.get("kb_id") in ("ipm", "pesticide_safety") and doc["id"] not in seen:
            passages.append(doc)
            seen.add(doc["id"])
    if not passages:
        for kb_id in ("pesticide_safety", "ipm"):
            for doc in idx.docs:
                if doc.get("kb_id") == kb_id:
                    passages.append(doc)

    lines = [
        "I can't recommend pesticide products or give chemical doses, mixing quantities or spray schedules. "
        "Using the wrong product, dose or timing can damage your crop, leave residues above legal limits, harm helpful insects, "
        "and affect your family's health and the price you get.",
        "",
        "**What to do instead**",
        "- Identify the problem first: scout 10–20 plants across the field in the early morning and note the pest or symptoms. "
        "Passages below describe what to look for and non-chemical steps.",
        "- Use integrated pest management first: resistant varieties, clean seed, timely sowing, field sanitation, pheromone or yellow sticky traps, "
        "hand-removal of eggs/larvae, and conserving natural enemies.",
        "- For any chemical treatment, ask your KVK or agriculture extension officer which product is approved for this crop and pest. "
        "Then follow the product label exactly for dose, method, safety precautions and the pre-harvest waiting period.",
    ]
    if passages:
        lines.append("")
        lines.append("**Relevant guidance from the knowledge base**")
        for doc in passages[:3]:
            if doc["type"] == "threat":
                lines.append(f"- **{doc['title']}**: {cc.trim_text(doc['text'], 420)}")
            else:
                lines.append(f"- **{doc['title']}**: {cc.trim_text(doc['text'], 420)}")
    lines.append("")
    lines.append("If you tell me the crop and what you are seeing on the plants, I can share the symptoms to check and non-chemical prevention steps.")
    sources = [cc.source_from_doc(d) for d in passages] + [
        cc.page_source("Crop Threat Intelligence (symptoms & safe next steps)", "/threats"),
    ]
    focus = _focus(crop=crop, threat=threat_code, intent="refusal", last_message=message)
    return _result("refusal", "\n".join(lines), sources=sources, passages=passages, focus=focus, refused=True)


def handle_off_topic(message: str, ctx: dict, hist_focus: dict) -> dict:
    reply = (
        "I can only help with farming and agriculture topics — crops, soil, seeds, weather, pests and diseases, "
        "fertilisers, market prices, price forecasts and selling decisions. I can't help with that request.\n\n"
        "Try asking something like:\n"
        "- \"Which crop should I grow this season?\"\n"
        "- \"Will it rain in the next 7 days?\"\n"
        "- \"What is today's mandi price for chickpea?\"\n"
        "- \"How do I manage pod borer without chemicals?\""
    )
    return _result("off_topic", reply, focus={**hist_focus, "intent": "off_topic"}, off_topic=True)


def handle_status(ctx: dict) -> dict:
    crops = ctx["crops"]
    if not crops:
        reply = (
            "You don't have an active crop yet, so there is no progress to summarise. "
            "Use **Smart Crop Selection** to choose a crop, then add it with a sowing date so I can track stages and tasks."
        )
        return _result("status", reply, sources=[cc.page_source("Smart Crop Selection", "/crop-selection")], focus=_focus(intent="status"))
    today = today_ist()
    lines = ["**Your crops this week**"]
    sources = []
    for c in crops[:3]:
        prog = c["progress"] or {}
        lines.append("")
        lines.append(f"**{c['short_name']}** — day {c['das']} after sowing" if c["das"] is not None else f"**{c['short_name']}**")
        if c["stage"]:
            lines.append(f"- Stage: {c['stage']} ({prog.get('progress_pct', 0)}% of the typical duration; about {prog.get('days_to_harvest')} days to the typical harvest window).")
        if c["tasks"]:
            lines.append("- Next tasks:")
            for t in c["tasks"]:
                late = (today - t.due_date).days
                when = f"overdue by {late} day(s)" if late > 0 else ("due today" if late == 0 else f"due in {-late} day(s)")
                lines.append(f"  - {t.title} ({when}, {t.due_date.strftime('%d %b')})")
        else:
            lines.append("- No pending tasks for this crop. Add your own tasks in Crop Health & Progress Tracking if needed.")
    if ctx["weather_summary"]:
        ws = ctx["weather_summary"]
        fc = ctx["weather"] or {}
        lines.append("")
        lines.append(
            f"**Weather (next 7 days, {'demo forecast' if fc.get('is_demo') else 'live forecast'}):** rain about {ws.get('rain_7d')} mm, "
            f"temperature {ws.get('tmin_min')}–{ws.get('tmax_max')}°C, average humidity {ws.get('avg_humidity')}%."
        )
    lines.append("")
    lines.append("Open **Crop Health & Progress Tracking** to tick off tasks and log field observations.")
    sources += [cc.page_source("Crop Health & Progress Tracking", "/tracking"), cc.page_source("Weather Intelligence", "/weather")]
    return _result("status", "\n".join(lines), sources=sources, focus=_focus(crop=crops[0]["slug"], intent="status"))


def handle_weather(db: Session, user: User, message: str, ent: dict, ctx: dict) -> dict:
    from backend.services import weather_service
    from backend.services.crop_stages import days_after_sowing

    forecast = ctx.get("weather")
    if not forecast:
        reply = (
            "I couldn't load a weather forecast right now. Open **Weather Intelligence** to try again — if the live "
            "weather service is unreachable the app shows a clearly-labelled demonstration forecast."
        )
        return _result("weather", reply, sources=[cc.page_source("Weather Intelligence", "/weather")], focus=_focus(intent="weather"))
    ws = ctx["weather_summary"]
    cur = forecast.get("current") or {}
    day0 = (forecast.get("daily") or [{}])[0]
    loc = forecast.get("location") or {}
    basis = "demonstration forecast with simulated values — the live weather service was not reachable" if forecast.get("is_demo") else "live Open-Meteo forecast"
    lines = [f"**Weather for {loc.get('label') or (user.village + ', ' + user.district)}** ({basis}):"]
    lines.append(
        f"- Today: {cur.get('condition') or day0.get('condition')}, {cur.get('temp')}°C "
        f"(min {day0.get('tmin')}°C / max {day0.get('tmax')}°C), humidity {cur.get('humidity')}%, wind {cur.get('wind')} km/h, "
        f"rain chance {day0.get('rain_prob')}% (about {day0.get('rain_mm')} mm)."
    )
    lines.append(
        f"- Next 7 days: total rain about {ws.get('rain_7d')} mm; temperature range {ws.get('tmin_min')}–{ws.get('tmax_max')}°C; "
        f"average humidity {ws.get('avg_humidity')}%; strongest wind about {ws.get('max_wind')} km/h."
    )
    slug = ent.get("crop")
    c = primary_ctx_crop(ctx, slug) if (slug or ctx["crops"]) else None
    crop_data = c["crop"] if c else (data_loader.crops_by_slug().get(slug) if slug else None)
    das = c["das"] if c and c["slug"] == (slug or c["slug"]) else None
    advisories = weather_service.build_advisories(forecast, crop_data, das)
    if advisories:
        lines.append("")
        lines.append(f"**Advisories for {'your ' + c['short_name'] if c else 'the next few days'}:**")
        for adv in advisories[:3]:
            during = cc.trim_text(adv.get("during", ""), 260)
            lines.append(f"- **{adv['title']}** ({adv['level']}): {adv['what']} — {during}")
    else:
        lines.append("- No weather advisory rule was triggered for the next 7 days (rules check heavy rain, heat, cold, wind, humidity, dry spells and sudden temperature changes).")
    if c and das is not None and c["stage"]:
        lines.append(f"- Your {c['short_name']} is at day {das} after sowing ({c['stage']}).")
    lines.append("")
    lines.append("Open **Weather Intelligence** for the day-by-day forecast chart and before/during/after actions for each advisory.")
    sources = [cc.page_source("Weather Intelligence", "/weather")]
    return _result("weather", "\n".join(lines), sources=sources, focus=_focus(crop=slug or (c["slug"] if c else None), intent="weather"))


def _market_sources(extra: list[str] | None = None) -> list[dict]:
    idx = cc.get_index()
    sources = [cc.page_source("Market Price Intelligence", "/market"), cc.page_source("Market Comparison (net realization)", "/market?tab=compare")]
    for doc in idx.docs:
        if doc.get("kb_id") in (extra or []):
            sources.append(cc.source_from_doc(doc))
    return sources


def _kb_doc(kb_id: str) -> dict | None:
    for doc in cc.get_index().docs:
        if doc.get("kb_id") == kb_id:
            return doc
    return None


def handle_market(db: Session, user: User, message: str, ent: dict, ctx: dict, intent: str, hist_focus: dict) -> dict:
    from backend.services import forecast_service, market_service

    crop_slug = ent.get("crop")
    cfg = market_config_for_crop(crop_slug) if crop_slug else None
    if cfg is None:
        commodity = hist_focus.get("commodity") if not crop_slug else None
        cfg = market_service.commodity_config(commodity) if commodity else None
    if cfg is None and ctx["crops"]:
        cfg = market_config_for_crop(ctx["crops"][0]["slug"])
    if cfg is None:
        names = ", ".join(c["name"] for c in data_loader.market_config()["commodities"])
        reply = (
            "Which commodity do you want prices for? I track these commodities: "
            f"{names}.\n\nAsk for example: \"What is today's price of Bengal Gram in Mysuru?\" or "
            "\"Should I sell onion now or wait?\""
        )
        return _result(intent, reply, sources=_market_sources(), focus=_focus(market=ent.get("market"), intent=intent))
    cname = cfg["name"]
    variety = cfg["varieties"][0]["name"]
    market = ent.get("market") or (hist_focus.get("market") if not ent.get("market") else None)
    sources = _market_sources(["price_change"])

    # ---- selling decision -----------------------------------------------------------------
    if intent == "selling":
        try:
            decision = market_service.selling_decision(
                db, user, ctx["farm"],
                {"commodity": cname, "variety": variety, "market": market, "quantity_quintals": 10, "urgency": "flexible"},
            )
        except ValueError as exc:
            reply = (
                f"I can't run a selling check for {cname} yet: {exc}\n\n"
                "Open **Market Price Intelligence → Selling Decision** and pick a market with stored price history."
            )
            return _result(intent, reply, sources=sources, focus=_focus(crop=cfg["crop_slug"], commodity=cname, market=market, intent=intent))
        mc = decision["market_context"]
        lines = [
            f"**Selling check: {cname} ({variety}) at {mc['market']}** — modal price ₹{mc['modal_price']:,.0f}/quintal on {mc['price_date']}"
            + (" (demonstration data)" if mc["is_demo"] else " (live data.gov.in)"),
            "",
            f"**{decision['action']['label']}** — {decision['action']['summary']}",
            f"Confidence: {decision['action']['confidence']}. {decision['action']['confidence_note']}",
            "",
            "**What the signals say:**",
        ]
        for s in decision["signals"]:
            tag = {"sell": "Supports selling", "hold": "Supports holding", "neutral": "Neutral"}.get(s["signal"], s["signal"])
            lines.append(f"- {tag} — **{s['factor']}:** {s['detail']}")
        net = decision["net_realization"]
        lines.append("")
        lines.append(
            f"**Estimated net realization:** about ₹{net['net_per_quintal']:,.0f}/quintal after transport, loading and market charges "
            f"({net['distance_km'] if net['distance_km'] is not None else 'distance n/a'} km, standard assumptions) → about ₹{net['estimated_net_proceeds']:,.0f} for 10 quintals."
        )
        if decision.get("breakeven"):
            b = decision["breakeven"]
            lines.append(
                f"Your breakeven of ₹{b['breakeven_price_per_quintal']:,.0f}/q is {'below' if b['above_breakeven'] else 'above'} the estimated net realization by ₹{abs(b['difference_per_quintal']):,.0f}/q."
            )
        lines.append(f"Storage: {decision['storage']['note']}")
        lines.append("")
        lines.append("**Next steps:**")
        for step in decision["next_steps"][:3]:
            lines.append(f"- {nc(step)}")
        if decision["warnings"]:
            lines.append("")
            for w in decision["warnings"]:
                lines.append(f"Note: {w}")
        lines.append("")
        lines.append("_This is decision support from stored prices, arrival patterns and standard cost assumptions — not a guarantee of the price you will get. Verify today's mandi rate and quality premiums locally._")
        sources = _market_sources(["selling_decisions", "price_change"])
        return _result(intent, "\n".join(lines), sources=sources, passages=[d for d in [_kb_doc("selling_decisions")] if d],
                       focus=_focus(crop=cfg["crop_slug"], commodity=cname, market=mc["market"], intent=intent))

    # ---- forecast -------------------------------------------------------------------------
    if intent == "forecast":
        chosen_market = market
        if not chosen_market:
            snap = market_service.price_snapshot_for_commodity(db, cname, variety)
            chosen_market = snap["best_market"]["market"] if snap else cfg["markets"][0]
        if chosen_market not in data_loader.market_config()["markets"]:
            chosen_market = cfg["markets"][0]
        fc = forecast_service.get_forecast(db, cname, variety, chosen_market, horizon=14, persist=False)
        sources = _market_sources(["forecast_limitations", "price_change"])
        if not fc["available"]:
            reply = (
                f"I can't produce a price forecast for {cname} ({variety}) at {chosen_market} right now: {fc['reason']}\n\n"
                "Open **Market Price Intelligence → Price Forecast** to check other markets or varieties."
            )
            return _result(intent, reply, sources=sources, focus=_focus(crop=cfg["crop_slug"], commodity=cname, market=chosen_market, intent=intent))
        s, m = fc["summary"], fc["model"]
        end = fc["forecast"][-1]
        direction_word = {"Rising": "higher", "Falling": "lower", "Stable": "broadly stable"}.get(s["direction"], s["direction"].lower())
        lines = [
            f"**Price forecast: {cname} ({variety}) at {chosen_market}**",
            f"- Last actual modal price: ₹{fc['last_actual_price']:,.0f}/quintal on {fc['last_actual_date']}"
            + (" (demonstration dataset)" if fc["is_demo"] else " (live data.gov.in)"),
            f"- Model estimate for {end['target_date']} (14 days ahead): **₹{s['expected_price_end']:,.0f}/quintal** ({s['expected_change_pct']:+.2f}% — expected to be {direction_word}).",
            f"- 80% prediction band on that date: ₹{s['interval_low_end']:,.0f}–₹{s['interval_high_end']:,.0f}/quintal. The band widens with the horizon.",
            f"- Reliability: **{s['reliability']}**. {s['reliability_note']}",
            f"- Model: {m['label']}; trained on {m['train_rows']} samples, tested on the most recent {m['test_rows']} day(s) (chronological holdout).",
            "",
            "_A forecast is a statistical estimate from past prices, not a promise. Arrivals, demand, policy and weather can push prices outside the band. Use the Selling Decision tool to combine it with arrivals and seasonality._",
        ]
        passages = [d for d in [_kb_doc("forecast_limitations"), _kb_doc("price_change")] if d]
        sources.append(cc.page_source("Market Price Intelligence → Price Forecast", "/market?tab=forecast"))
        return _result(intent, "\n".join(lines), sources=sources, passages=passages,
                       focus=_focus(crop=cfg["crop_slug"], commodity=cname, market=chosen_market, intent=intent))

    # ---- current market price -------------------------------------------------------------
    snap = market_service.price_snapshot_for_commodity(db, cname, variety, market)
    if snap is None:
        reply = f"I don't have stored prices for {cname} ({variety})" + (f" at {market}" if market else "") + " yet."
        return _result(intent, reply, sources=sources, focus=_focus(crop=cfg["crop_slug"], commodity=cname, market=market, intent=intent))
    basis = "demonstration dataset (simulated prices — not live mandi rates)" if snap["is_demo"] else "live data.gov.in (AGMARKNET) observations"
    lines = [f"**{snap['commodity']} ({snap['variety']}) — latest stored prices** ({snap['price_date']}; {basis})"]
    rows = sorted(snap["markets"], key=lambda r: -r["modal_price"])
    if market:
        r = rows[0]
        chg = f"{r['change_pct']:+.2f}% ({r['trend']})" if r["change_pct"] is not None else "no prior day to compare"
        lines.append(f"- {r['market']} ({r['district']}, {r['state']}): modal **₹{r['modal_price']:,.0f}/quintal** (min ₹{r['min_price']:,.0f} – max ₹{r['max_price']:,.0f}); day change {chg}.")
    else:
        for r in rows[:4]:
            chg = f"{r['change_pct']:+.2f}% ({r['trend']})" if r["change_pct"] is not None else "no prior day"
            lines.append(f"- {r['market']} ({r['state']}): **₹{r['modal_price']:,.0f}/quintal** — day change {chg}")
        lines.append(f"- Average modal price across {snap['markets_count']} market(s): ₹{snap['avg_modal_price']:,.0f}/quintal (day change {snap['avg_change_pct'] if snap['avg_change_pct'] is not None else 'n/a'}%).")
        lines.append(f"- Highest modal price today: {snap['best_market']['market']} at ₹{snap['best_market']['modal_price']:,.0f}/quintal. Highest price does not always mean highest net realization after transport — check Market Comparison.")
    lines.append("")
    lines.append(f"Trend labels use: Stable within ±{settings_slight()}%, Slightly rising/falling up to ±{settings_trend()}%, else Rising/Falling.")
    lines.append("Want more? Ask \"Should I sell now or wait?\", \"What is the 14-day price forecast?\" or compare markets after transport costs.")
    return _result(intent, "\n".join(lines), sources=_market_sources(["price_change", "market_terms"]),
                   passages=[d for d in [_kb_doc("price_change"), _kb_doc("market_terms")] if d],
                   focus=_focus(crop=cfg["crop_slug"], commodity=cname, market=market or snap["best_market"]["market"], intent=intent))


def settings_slight() -> str:
    from backend.core.config import settings

    return f"{settings.price_slight_threshold_pct:g}"


def settings_trend() -> str:
    from backend.core.config import settings

    return f"{settings.price_trend_threshold_pct:g}"


def nc(text: str) -> str:
    """Normalise a sentence for embedding in a bullet (lower-case first letter, strip trailing period)."""
    t = (text or "").strip().rstrip(".")
    return (t[:1].lower() + t[1:]) if t else t


def handle_pest(db: Session, user: User, message: str, ent: dict, ctx: dict, hist_focus: dict) -> dict:
    from backend.services import threat_service

    idx = cc.get_index()
    crop = ent.get("crop") or (hist_focus.get("crop") if not ent.get("crop") else None)
    if crop is None and ctx["crops"]:
        crop = ctx["crops"][0]["slug"]
    threat_code = ent.get("threat")
    crop_data = data_loader.crops_by_slug().get(crop) if crop else None
    c_ctx = primary_ctx_crop(ctx, crop) if crop else None
    das = c_ctx["das"] if c_ctx and c_ctx["slug"] == crop else None
    ws = ctx.get("weather_summary") or {}
    risk_by_code: dict[str, dict] = {}
    if crop and das is not None and ws:
        try:
            for t in threat_service.threats_for_crop(crop, das, ws):
                risk_by_code[t["code"]] = t
        except Exception:
            risk_by_code = {}

    query = message + (f" {crop_data['name']}" if crop_data else "")
    threat_results = idx.search(query, top_k=5, crop=crop, types=("threat",), include_generic=True)
    chosen: list[tuple[float, dict]] = []
    if threat_code:
        for score, doc in threat_results:
            if doc.get("threat_code") == threat_code:
                chosen.append((score + 5.0, doc))
    for score, doc in threat_results:
        if len(chosen) >= 3:
            break
        if doc["id"] not in {d["id"] for _, d in chosen} and (score >= 1.5 or (threat_code and score >= 0.9)):
            chosen.append((score, doc))
    if not chosen and crop_data:
        # Show the most relevant threats for this crop when nothing matched strongly.
        applicable = [t for t in data_loader.threats() if crop in (t.get("crops") or [])]
        applicable.sort(key=lambda t: {"high": 0, "medium": 1, "low": 2}.get(str(t.get("base_risk", "low")).lower(), 3))
        for t in applicable[:2]:
            doc = next((d for d in idx.docs if d["id"] == f"threat:{t['code']}"), None)
            if doc:
                chosen.append((0.5, doc))

    kb_results = idx.search(query, top_k=3, types=("knowledge",))
    kb_docs = [doc for score, doc in kb_results if score >= 1.2][:2]
    if not any(d.get("kb_id") in ("ipm", "pesticide_safety") for d in kb_docs):
        d = _kb_doc("pesticide_safety")
        if d:
            kb_docs.append(d)

    passages = [doc for _, doc in chosen] + kb_docs
    sources = [cc.source_from_doc(d) for d in passages] + [
        cc.page_source("Crop Threat Intelligence", "/threats"),
        cc.page_source("Crop Health & Progress Tracking (log symptoms & upload a leaf photo)", "/tracking"),
    ]
    crop_label = crop_data["name"] if crop_data else "your crop"
    if not chosen:
        reply = (
            "I don't have a specific match for that symptom yet. Tell me the crop and what you are seeing "
            "(which plant part is affected, colour and shape of spots, wilting, holes, insects on the underside of leaves, "
            "and how fast it is spreading), and I'll suggest what to check.\n\n"
            "General first step: scout 10–20 plants across the field early in the morning, compare healthy and affected plants, "
            "and check under leaves and near the soil line. Use the Crop Threat Intelligence page to compare symptoms, and confirm "
            "with your KVK before buying any treatment."
        )
        return _result("pest", reply, sources=sources, passages=passages, focus=_focus(crop=crop, threat=threat_code, intent="pest"))

    lines = [f"**Possible causes to check for {crop_label}** — these are possibilities from the threat library based on what you described, not a confirmed diagnosis."]
    for i, (_score, doc) in enumerate(chosen, start=1):
        code = doc.get("threat_code")
        raw = next((t for t in data_loader.threats() if t["code"] == code), None)
        if not raw:
            continue
        risk = risk_by_code.get(code)
        risk_txt = ""
        if risk:
            risk_txt = f" Current risk indicator: **{risk['risk_level']}** ({risk['risk_score']}/95) — {risk['triggered_by'][0] if risk['triggered_by'] else 'based on crop stage and weather.'}"
        lines.append("")
        lines.append(f"**{i}. {raw['name']}** ({raw['category']}).{risk_txt}")
        lines.append(f"- What it is: {raw['summary']}")
        if raw.get("symptoms"):
            lines.append("- Look for: " + "; ".join(raw["symptoms"][:4]) + ".")
        steps = list(raw.get("prevention") or [])[:2] + list(raw.get("next_steps") or [])[:2]
        if steps:
            lines.append("- Safe action steps:")
            for s in steps:
                lines.append(f"  - {s}")
    lines.append("")
    lines.append("**How to confirm:** inspect plants early morning, take close-up photos of affected and healthy parts, and show them to your KVK or extension officer. You can also upload a leaf photo in Crop Health & Progress Tracking — the automated image model is optional, and the app will clearly say if it is unavailable instead of guessing.")
    if any(d.get("kb_id") in ("ipm", "pesticide_safety") for d in kb_docs):
        ipm = next((d for d in kb_docs if d.get("kb_id") == "ipm"), None)
        if ipm:
            lines.append(f"**Integrated pest management first:** {cc.trim_text(ipm['text'], 320)}")
    lines.append("")
    lines.append("Smart Farmer does not recommend pesticide products or doses. If a chemical treatment is needed, ask your KVK which product is approved for this crop and pest, then follow the product label exactly, including the pre-harvest waiting period.")
    if crop:
        lines.append("")
        lines.append(f"You can log what you see in **Crop Health & Progress Tracking** so it is saved with your {crop_data['name']} crop, and check **Crop Threat Intelligence** for the full symptom list.")
    return _result("pest", "\n".join(lines), sources=sources, passages=passages,
                   focus=_focus(crop=crop, threat=chosen[0][1].get("threat_code") if chosen else threat_code, intent="pest"))


def handle_guide(db: Session, user: User, message: str, ent: dict, ctx: dict, intent: str, hist_focus: dict) -> dict:
    idx = cc.get_index()
    crops_by_slug = data_loader.crops_by_slug()
    crop = ent.get("crop") or (hist_focus.get("crop") if not ent.get("crop") else None)
    if crop is None and ctx["crops"]:
        crop = ctx["crops"][0]["slug"]
    if crop is None or crop not in crops_by_slug:
        names = ", ".join(cc.short_crop_name(c) for c in crops_by_slug.values())
        reply = (
            "Which crop are you asking about? I have cultivation guides for: " + names + ".\n\n"
            "For example: \"How do I grow chickpea?\", \"What is the seed rate for wheat?\" or \"When should I harvest onion?\""
        )
        return _result(intent, reply, sources=[cc.page_source("Cultivation Guide", "/cultivation-guide")], focus=_focus(intent=intent))
    cd = crops_by_slug[crop]
    crop_name = cd["name"]
    query = message + f" {crop_name} {crop}"
    results = idx.search(query, top_k=3, crop=crop, types=("guide", "profile"))
    chosen = [doc for score, doc in results if score >= 1.2]
    if not chosen:
        preferred = ["sowing_method", "growth_stages", "irrigation_schedule"]
        for key in preferred:
            d = next((x for x in idx.docs if x["id"] == f"guide:{crop}:{key}"), None)
            if d:
                chosen.append(d)
    chosen = chosen[:2]
    c_ctx = primary_ctx_crop(ctx, crop)
    lines = [f"**{crop_name} — from the cultivation guide**"]
    if c_ctx and c_ctx["slug"] == crop and c_ctx["das"] is not None:
        lines.append(f"Your crop is at day {c_ctx['das']} after sowing ({c_ctx['stage'] or 'stage not set'}).")
    lines.append("")
    for doc in chosen:
        label = cc.GUIDE_SECTIONS.get(doc.get("section"), "Crop profile") if doc["type"] == "guide" else "Crop profile"
        lines.append(f"**{label}:** {cc.trim_text(doc['text'], 700)}")
        lines.append("")
    if c_ctx and c_ctx["slug"] == crop and c_ctx["tasks"]:
        today = today_ist()
        lines.append("**Your next tasks for this crop:**")
        for t in c_ctx["tasks"][:3]:
            late = (today - t.due_date).days
            when = f"overdue by {late} day(s)" if late > 0 else ("due today" if late == 0 else f"due in {-late} day(s)")
            lines.append(f"- {t.title} ({when})")
        lines.append("")
    lines.append(f"The full 19-section guide (varieties, seed treatment, spacing, irrigation, nutrients, weeds, pests, harvest, storage and selling) is on the **Cultivation Guide** page for {crop_name}.")
    lines.append("_For any chemical input, follow the product label and local KVK advice; Smart Farmer does not recommend pesticide products or doses._")
    sources = [cc.source_from_doc(d) for d in chosen] + [cc.page_source(f"Cultivation Guide — {crop_name}", f"/cultivation-guide?crop={crop}")]
    return _result(intent, "\n".join(lines), sources=sources, passages=chosen, focus=_focus(crop=crop, intent=intent))


def handle_crop_selection(db: Session, user: User, message: str, ent: dict, ctx: dict) -> dict:
    from backend.services import crop_engine

    crops_by_slug = data_loader.crops_by_slug()
    season = ent.get("season")
    if not season and ent.get("month"):
        m = ent["month"]
        season = "kharif" if m in (6, 7, 8, 9) else ("zaid" if m in (3, 4, 5) else "rabi")
    farm = ctx.get("farm")
    if farm is None:
        season = season or "kharif"
        candidates = [c for c in crops_by_slug.values() if season in c.get("seasons", [])][:5]
        lines = [
            f"To rank crops for **your** land I need your farm profile (soil type, pH, water availability, irrigation method, season and location). "
            f"It takes a minute in **Farm Profile** — then ask me again and I'll score every crop with the reasons.",
            "",
            f"Crops that are normally grown in **{crop_engine.SEASON_LABELS.get(season, season)}**: " + ", ".join(c["name"] for c in candidates) + ".",
            "",
            "_General information only — suitability depends on your soil test, water supply and local climate._",
        ]
        sources = [cc.page_source("Farm Profile", "/farm-profile"), cc.page_source("Smart Crop Selection", "/crop-selection")]
        return _result("crop_selection", "\n".join(lines), sources=sources, focus=_focus(intent="crop_selection"))
    chosen_season = season or farm.farming_season or "kharif"
    inputs = {
        "state": farm.state,
        "season": chosen_season,
        "soil_type": farm.soil_type,
        "soil_ph": farm.soil_ph,
        "water_availability": farm.water_availability,
        "irrigation_method": farm.irrigation_method,
        "area": farm.total_area,
        "area_unit": farm.area_unit,
        "previous_crops": farm.previous_crops or "",
        "preferred_category": None,
        "temperature_c": None,
        "expected_rainfall_mm": None,
    }
    rec = crop_engine.recommend(inputs, top_n=3)
    lines = [
        f"**Crop suitability for your farm** — {farm.village}, {farm.district}, {farm.state} · {crop_engine.SEASON_LABELS.get(chosen_season, chosen_season)}",
        f"Inputs used: {crop_engine.SOIL_LABELS.get(farm.soil_type, farm.soil_type)}, pH {farm.soil_ph if farm.soil_ph is not None else 'not entered'}, "
        f"water: {crop_engine.AVAILABILITY_LABELS.get(farm.water_availability, farm.water_availability)}, irrigation: {crop_engine.IRRIGATION_LABELS.get(farm.irrigation_method, farm.irrigation_method)}, area {farm.total_area:g} {farm.area_unit}.",
        "",
    ]
    for i, item in enumerate(rec["top"], start=1):
        fav = "; ".join(cc.trim_text(x.rstrip("."), 120) for x in item["favourable_points"][:2]) if item["favourable_points"] else "no strong matching factors"
        lim = "; ".join(cc.trim_text(x.rstrip("."), 120) for x in item["limiting_points"][:2]) if item["limiting_points"] else "no major limiting factor spotted"
        lines.append(f"**{i}. {item['name']} — {item['score']}/100 ({item['label']})**")
        lines.append(f"- Strongest matches: {fav}.")
        lines.append(f"- Watch out for: {lim}.")
        lines.append(f"- Typical duration {item['requirement_summary']['duration_days']}; harvest window if sown in season: {item['requirement_summary'].get('harvest_window') or item['harvest_if_sown_today']['earliest'] + ' to ' + item['harvest_if_sown_today']['latest']}.")
        lines.append("")
    if rec.get("estimated_inputs"):
        lines.append(
            f"Temperature and/or rainfall were not entered, so {rec['region_norm']['state']} {chosen_season} climate normals "
            f"(~{rec['region_norm']['temperature_c']}°C, ~{rec['region_norm']['rainfall_mm']} mm) were used and marked as estimates."
        )
        lines.append("")
    lines.append("Scores add up from soil (20) + pH (10) + temperature (18) + rainfall (14) + water & irrigation (14) + season (10) + location (6) + preference (8). They are planning guidance from requirement ranges — not a guarantee of yield or profit.")
    lines.append("Confirm soil type and pH with a soil test: location or GPS is not a soil test. Open **Smart Crop Selection** to compare more crops and see the full factor breakdown.")
    sources = []
    for item in rec["top"]:
        d = next((x for x in cc.get_index().docs if x["id"] == f"profile:{item['slug']}"), None)
        if d:
            sources.append(cc.source_from_doc(d))
    sources.append(cc.page_source("Smart Crop Selection", "/crop-selection"))
    passages = [x for x in cc.get_index().docs if x["id"] == f"profile:{rec['top'][0]['slug']}"] if rec["top"] else []
    return _result("crop_selection", "\n".join(lines), sources=sources, passages=passages,
                   focus=_focus(crop=rec["top"][0]["slug"] if rec["top"] else None, intent="crop_selection"))


def handle_soil(message: str, ent: dict, ctx: dict) -> dict:
    idx = cc.get_index()
    crop = ent.get("crop")
    results = idx.search(message + (" soil" if "soil" not in message.lower() else ""), top_k=3, types=("knowledge",))
    soil_kb = [(s, d) for s, d in results if d.get("kb_id") in ("soil_types", "soil_ph") and s >= 1.0]
    crop_docs = []
    if crop:
        cd = data_loader.crops_by_slug().get(crop)
        if cd:
            for score, d in idx.search(message + f" {cd['name']}", top_k=2, crop=crop, types=("guide", "profile")):
                if d.get("section") in ("soil_preparation", "nutrient_management") or d["type"] == "profile":
                    crop_docs.append(d)
                    break
    chosen = [d for _, d in soil_kb[:2]] + crop_docs[:1]
    if not chosen:
        d = _kb_doc("soil_ph")
        if d:
            chosen = [d]
    lines = ["**Soil guidance**", ""]
    for doc in chosen:
        lines.append(f"**{doc['title']}:** {cc.trim_text(doc['text'], 520)}")
        lines.append("")
    lines.append("A soil test (available at KVKs and agriculture department labs) is the only reliable way to know your soil type, pH and nutrient levels. GPS location or a crop score is not a soil test.")
    if crop:
        cd = data_loader.crops_by_slug().get(crop)
        if cd:
            lines.append(f"{cd['name']} prefers pH {cd['ph_min']}–{cd['ph_max']} and soils such as {', '.join(s.replace('_', ' ') for s in cd['soil_types'][:4])}.")
    sources = [cc.source_from_doc(d) for d in chosen]
    return _result("soil", "\n".join(lines), sources=sources, passages=chosen, focus=_focus(crop=crop, intent="soil"))


def handle_support(message: str, ent: dict, ctx: dict) -> dict:
    idx = cc.get_index()
    results = idx.search(message, top_k=4, types=("knowledge",))
    chosen = [d for s, d in results if s >= 1.0][:2]
    if not chosen:
        d = _kb_doc("kvk_support")
        if d:
            chosen = [d]
    lines = [
        "I don't keep a verified, up-to-date list of government scheme amounts, eligibility rules or deadlines, so I won't guess. "
        "Scheme details change and vary by state — wrong information could cost you time or money.",
        "",
        "**Where to get reliable help:** your local Krishi Vigyan Kendra (KVK), agriculture department office, or bank/primary cooperative for credit, "
        "and the official state agriculture portal or PM-KISAN portal for central schemes. Keep land records, Aadhaar, bank details and sowing proof ready when you ask.",
        "",
    ]
    for doc in chosen:
        lines.append(f"**{doc['title']}:** {cc.trim_text(doc['text'], 480)}")
        lines.append("")
    lines.append("If you tell me your state, I can point you to the right kind of office; for exact scheme rules always confirm with the official source.")
    sources = [cc.source_from_doc(d) for d in chosen]
    return _result("support", "\n".join(lines), sources=sources, passages=chosen, focus=_focus(intent="support"))


def handle_general(db: Session, user: User, message: str, ent: dict, ctx: dict, hist_focus: dict, retrieval: list[tuple[float, dict]]) -> dict | None:
    """Answer a general agriculture question from the top retrieved passage(s). Returns None if nothing relevant."""
    if not retrieval:
        return None
    best_score, best = retrieval[0]
    if best_score < cc.MIN_RETRIEVAL_SCORE and not cc.has_agri_signal(message, cc.tokenize(message)):
        return None
    if best_score < 1.0:
        return None
    chosen = [best]
    for score, doc in retrieval[1:3]:
        if score >= max(1.2, best_score * 0.55) and doc["id"] != best["id"]:
            chosen.append(doc)
    lines = []
    for i, doc in enumerate(chosen[:2], start=1):
        lines.append(f"**{doc['title']}:** {cc.trim_text(doc['text'], 700)}")
        lines.append("")
    lines.append("_This comes from the Smart Farmer agriculture knowledge base. For field decisions that involve money or chemicals, confirm locally with your KVK or extension officer._")
    crop = ent.get("crop") or (best.get("crop") if best["type"] in ("guide", "profile") else None) or hist_focus.get("crop")
    return _result("general", "\n".join(lines), sources=[cc.source_from_doc(d) for d in chosen], passages=chosen,
                   focus=_focus(crop=crop, intent="general"))


# ---------------------------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------------------------
def generate(db: Session, user: User, message: str, ent: dict, hist_focus: dict, ctx: dict) -> dict:
    """Produce the deterministic grounded answer for a message. Always returns a result dict."""
    intent = detect_intent(message, ent, ctx)
    followup = bool(FOLLOWUP_RE.search(message.lower())) or len(cc.tokenize(message)) <= 3

    if intent == "greeting":
        return handle_greeting(message, ctx)
    if intent == "thanks":
        return handle_thanks(message, ctx)
    if intent == "bye":
        return handle_bye(message, ctx)
    if intent == "status":
        return handle_status(ctx)
    if intent == "crop_selection":
        return handle_crop_selection(db, user, message, ent, ctx)
    if intent == "weather":
        return handle_weather(db, user, message, ent, ctx)
    if intent in ("market", "forecast", "selling"):
        return handle_market(db, user, message, ent, ctx, intent, hist_focus)
    if intent == "pest":
        return handle_pest(db, user, message, ent, ctx, hist_focus)
    if intent == "support":
        return handle_support(message, ent, ctx)
    if intent == "soil":
        return handle_soil(message, ent, ctx)
    if intent == "guide":
        return handle_guide(db, user, message, ent, ctx, intent, hist_focus)

    # general: BM25 retrieval with crop context when available
    # Off-topic guard: a general question with no agriculture signal and no follow-up cue must not borrow
    # the farmer's crop context (otherwise "what is the capital of France" would retrieve a chickpea guide).
    tokens = cc.tokenize(message)
    has_entity = any(ent.get(k) for k in ("crop", "market", "threat", "season"))
    if not has_entity and not cc.has_agri_signal(message, tokens) and not FOLLOWUP_RE.search(message.lower()):
        return handle_off_topic(message, ctx, hist_focus)
    idx = cc.get_index()
    crop = ent.get("crop") or (hist_focus.get("crop") if not ent.get("crop") else None)
    search_text = message
    if not crop and ctx["crops"]:
        crop = ctx["crops"][0]["slug"]
    if crop and followup:
        search_text = f"{message} {crop}"
    results = idx.search(search_text, top_k=4, crop=crop if cc.tokenize(message) else None)
    result = handle_general(db, user, message, {**ent, "crop": ent.get("crop")}, ctx, hist_focus, results)
    if result is not None:
        return result
    return handle_off_topic(message, ctx, hist_focus)
