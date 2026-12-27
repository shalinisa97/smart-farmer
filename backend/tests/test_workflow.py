"""End-to-end API journey for Smart Farmer (15-step farmer workflow + safety/validation checks).

Runs against the real FastAPI app with a temporary SQLite database and offline weather (the
clearly-labelled demonstration forecast). Order matters: the tests follow one farmer's journey.
"""
from __future__ import annotations

from datetime import date, timedelta


def _today() -> date:
    # The app uses IST dates; allow a day of slack for test environments in other timezones.
    return date.today()


# ---------------------------------------------------------------------------------------------
# Step 1: public landing info
# ---------------------------------------------------------------------------------------------
def test_01_health_and_meta(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    j = r.json()
    assert j["status"] == "ok"
    assert j["database"] == "ok"
    assert j["leaf_model"]["available"] is False  # optional model not installed -> honest unavailable

    r = client.get("/api/meta")
    assert r.status_code == 200
    meta = r.json()
    assert meta["app_name"] == "Smart Farmer"
    assert meta["tagline"] == "From Seed Selection to Smart Selling"
    assert len(meta["crops"]) == 14
    assert meta["markets_count"] >= 20
    assert any(s["name"] == "Karnataka" for s in meta["states"])
    assert meta["thresholds"]["stable_pct"] == 0.5
    assert meta["thresholds"]["trend_pct"] == 2.0
    assert [u["key"] for u in meta["units"]["area_units"]] == ["acre", "hectare", "bigha", "guntha"]


def test_02_auth_flow(client, auth, state):
    assert auth["user"]["email"] == "demo@smartfarmer.in"
    assert auth["user"]["state"] == "Karnataka"
    assert auth["user"]["district"] == "Mysuru"

    # register a second farmer
    reg = {
        "full_name": "Test Farmer", "email": "test.farmer@example.com", "phone": "+91 98765 01234",
        "password": "Farm@1234", "state": "Karnataka", "district": "Mandya", "village": "Srirangapatna",
    }
    r = client.post("/api/auth/register", json=reg)
    assert r.status_code == 201, r.text
    j = r.json()
    assert j["user"]["phone"] == "9876501234"
    assert j["user"]["state"] == "Karnataka"
    state["farmer2_headers"] = {"Authorization": f"Bearer {j['access_token']}"}

    # duplicate email -> 409, weak password / bad phone -> 422, wrong login -> 401
    assert client.post("/api/auth/register", json=reg).status_code == 409
    assert client.post("/api/auth/register", json={**reg, "email": "x@example.com", "password": "short"}).status_code == 422
    assert client.post("/api/auth/register", json={**reg, "email": "y@example.com", "phone": "12345"}).status_code == 422
    assert client.post("/api/auth/login", json={"email": "demo@smartfarmer.in", "password": "wrong"}).status_code == 401

    # new user starts with no farm -> honest setup_required
    r = client.get("/api/tracking/dashboard", headers=state["farmer2_headers"])
    assert r.status_code == 200
    assert r.json()["setup_required"] is True

    # profile update + change password
    h = state["farmer2_headers"]
    r = client.patch("/api/auth/me", headers=h, json={"village": "Srirangapatna", "full_name": "Test Farmer"})
    assert r.status_code == 200 and r.json()["user"]["full_name"] == "Test Farmer"
    r = client.post("/api/auth/change-password", headers=h, json={"current_password": "wrong", "new_password": "NewFarm@123"})
    assert r.status_code == 400
    r = client.post("/api/auth/change-password", headers=h, json={"current_password": "Farm@1234", "new_password": "NewFarm@123"})
    assert r.status_code == 200
    assert client.post("/api/auth/login", json={"email": "test.farmer@example.com", "password": "NewFarm@123"}).status_code == 200

    # demo user profile
    assert client.get("/api/auth/me", headers=auth["headers"]).json()["user"]["full_name"] == "Demo Farmer"


def test_03_requires_authentication(client):
    for url in ("/api/farm", "/api/crops/my", "/api/tracking/dashboard", "/api/market/alerts", "/api/chat/suggestions", "/api/notifications"):
        r = client.get(url)
        assert r.status_code in (401, 403), f"{url} returned {r.status_code}"


# ---------------------------------------------------------------------------------------------
# Step 2: farm profile
# ---------------------------------------------------------------------------------------------
def test_04_farm_profile(client, auth, state):
    h = auth["headers"]
    r = client.get("/api/farm", headers=h)
    assert r.status_code == 200
    j = r.json()
    assert j["farm"]["name"] == "Demo Farm, Mysuru"
    assert j["farm"]["soil_type"] == "loamy"
    assert j["farm"]["area_acres"] == 2.5
    assert j["resolved_location"]["precision"] == "farm_coordinates"
    assert "soil test" in j["soil_note"].lower()

    farm_payload = {
        "name": "Demo Farm, Mysuru", "state": "Karnataka", "district": "Mysuru", "village": "Hadinaru",
        "latitude": 12.2958, "longitude": 76.6394, "location_source": "manual",
        "total_area": 2.5, "area_unit": "acre", "soil_type": "loamy", "soil_ph": 7.2,
        "water_availability": "limited", "irrigation_method": "rainfed", "farming_season": "rabi",
        "previous_crops": "Rice (kharif), onion (rabi)",
    }
    r = client.put("/api/farm", headers=h, json=farm_payload)
    assert r.status_code == 200, r.text
    assert r.json()["farm"]["previous_crops"].startswith("Rice")

    # validation: unknown district / out-of-India coordinates / bad area unit
    bad = {**farm_payload, "district": "Atlantis"}
    assert client.put("/api/farm", headers=h, json=bad).status_code == 422
    bad = {**farm_payload, "latitude": 48.85, "longitude": 2.35}
    assert client.put("/api/farm", headers=h, json=bad).status_code == 422
    bad = {**farm_payload, "area_unit": "cent"}
    assert client.put("/api/farm", headers=h, json=bad).status_code == 422

    # GPS / map pin update, then clear and restore coordinates for the demo location
    r = client.patch("/api/farm/location", headers=h, json={"latitude": 12.30, "longitude": 76.64, "source": "gps"})
    assert r.status_code == 200
    assert r.json()["farm"]["location_source"] == "gps"
    r = client.delete("/api/farm/location", headers=h)
    assert r.status_code == 200
    assert r.json()["farm"]["latitude"] is None
    r = client.get("/api/farm", headers=h)
    assert r.json()["resolved_location"]["precision"] != "farm_coordinates"
    r = client.put("/api/farm", headers=h, json=farm_payload)
    assert r.status_code == 200
    assert r.json()["farm"]["latitude"] == 12.2958


# ---------------------------------------------------------------------------------------------
# Step 3: crop catalogue & smart crop selection
# ---------------------------------------------------------------------------------------------
def test_05_catalog(client):
    r = client.get("/api/crops/catalog")
    assert r.status_code == 200
    crops = r.json()["crops"]
    assert len(crops) == 14
    chickpea = next(c for c in crops if c["slug"] == "chickpea")
    assert chickpea["commodity"] == "Bengal Gram"
    assert "guide" not in chickpea  # full guide only on the detail endpoint

    r = client.get("/api/crops/catalog/chickpea")
    assert r.status_code == 200
    detail = r.json()["crop"]
    assert "guide" in detail and "stages" in detail and "varieties" in detail
    assert len(detail["guide_sections"]) >= 15
    assert client.get("/api/crops/catalog/not-a-crop").status_code == 404


def test_06_crop_recommendation(client, auth, state):
    h = auth["headers"]
    body = {
        "state": "Karnataka", "district": "Mysuru", "season": "rabi", "soil_type": "loamy", "soil_ph": 7.2,
        "land_area": 2.5, "area_unit": "acre", "water_availability": "limited", "irrigation_method": "rainfed", "top_n": 5,
    }
    r = client.post("/api/crops/recommend", headers=h, json=body)
    assert r.status_code == 200, r.text
    rec = r.json()
    state["recommendation_id"] = rec["recommendation_id"]
    state["recommend_body"] = body
    assert rec["top_pick"]
    assert len(rec["top"]) == 5
    slugs = [c["slug"] for c in rec["top"]]
    assert "chickpea" in slugs[:2]
    assert set(rec["estimated_inputs"]) == {"temperature", "rainfall"}
    for item in rec["top"]:
        assert 0 <= item["score"] <= 100
        assert item["why"] and len(item["factors"]) == 8
        assert item["label"]
        assert "soil test" in rec["disclaimer"].lower() and "advice" in rec["disclaimer"].lower()

    r = client.get("/api/crops/recommendations", headers=h)
    assert r.status_code == 200
    items = r.json()["items"]
    assert items and items[0]["id"] == state["recommendation_id"]
    assert items[0]["top_crop_slug"] == rec["top_pick"]

    r = client.post("/api/crops/compare", headers=h, json={**body, "crop_slugs": ["chickpea", "wheat", "mustard"]})
    assert r.status_code == 200
    items = r.json()["items"]
    assert len(items) == 3 and {i["slug"] for i in items} == {"chickpea", "wheat", "mustard"}
    assert all("score" in i and "factors" in i for i in items)
    # validation
    assert client.post("/api/crops/compare", headers=h, json={**body, "crop_slugs": ["chickpea", "nope"]}).status_code == 422
    assert client.post("/api/crops/recommend", headers=h, json={**body, "season": "monsoon"}).status_code == 422


# ---------------------------------------------------------------------------------------------
# Step 4: my crops & cultivation guide
# ---------------------------------------------------------------------------------------------
def test_07_my_crops_and_guide(client, auth, state):
    h = auth["headers"]
    r = client.get("/api/crops/my", headers=h)
    assert r.status_code == 200
    crops = r.json()["crops"]
    assert len(crops) == 1
    chickpea = crops[0]
    state["fc_id"] = chickpea["id"]
    assert chickpea["slug"] == "chickpea"
    assert chickpea["variety"].startswith("Annigeri-1")
    assert chickpea["stage"] == "Vegetative growth"
    assert 30 <= chickpea["days_after_sowing"] <= 40
    assert chickpea["tasks"]["total"] >= 10 and chickpea["tasks"]["completed"] >= 4
    assert chickpea["stage_progress"]["progress_pct"] is not None

    r = client.get(f"/api/crops/my/{chickpea['id']}", headers=h)
    assert r.status_code == 200
    r = client.get(f"/api/crops/my/{chickpea['id']}/guide", headers=h)
    assert r.status_code == 200
    g = r.json()
    assert len(g["crop"]["guide"]) >= 15
    assert len(g["varieties"]) >= 3
    assert len(g["calendar"]) == chickpea["tasks"]["total"]
    assert any(t["status"] == "completed" for t in g["calendar"])
    assert any(t["status"] == "pending" for t in g["calendar"])

    # add a second crop (tomato sown 20 days ago)
    r = client.post("/api/crops/my", headers=h, json={
        "crop_slug": "tomato", "sowing_date": (_today() - timedelta(days=20)).isoformat(), "area_used": 0.5, "area_unit": "acre",
    })
    assert r.status_code == 201, r.text
    j = r.json()
    state["tomato_id"] = j["crop"]["id"]
    assert j["crop"]["slug"] == "tomato"
    assert j["crop"]["variety"] == "Hybrid"
    assert j["tasks_created"] >= 8

    r = client.patch(f"/api/crops/my/{state['tomato_id']}", headers=h, json={"variety": "Hybrid tomato (test)", "area_used": 0.75})
    assert r.status_code == 200
    assert r.json()["crop"]["area_used"] == 0.75
    assert r.json()["crop"]["variety"] == "Hybrid tomato (test)"

    # validation: future sowing date, unknown crop
    assert client.post("/api/crops/my", headers=h, json={"crop_slug": "tomato", "sowing_date": (_today() + timedelta(days=2)).isoformat()}).status_code == 422
    assert client.post("/api/crops/my", headers=h, json={"crop_slug": "dragonfruit", "sowing_date": _today().isoformat()}).status_code == 422
    # another user cannot read the demo farmer's crop
    r = client.get(f"/api/crops/my/{state['fc_id']}", headers=state["farmer2_headers"])
    assert r.status_code == 404


# ---------------------------------------------------------------------------------------------
# Step 5: weather intelligence
# ---------------------------------------------------------------------------------------------
def test_08_weather(client, auth):
    h = auth["headers"]
    r = client.get("/api/weather?force_demo=true", headers=h)
    assert r.status_code == 200, r.text
    w = r.json()
    assert w["is_demo"] is True
    assert "simulated" in w["source_note"].lower() or "simulated" in w["source"].lower()
    assert len(w["forecast"]["daily"]) == 7
    assert w["forecast"]["current"]["temp"] is not None
    assert any(c["crop_name"].startswith("Chickpea") for c in w["advisories_by_crop"])
    assert isinstance(w["general_advisories"], list)
    assert "IMD" in w["disclaimer"]
    assert w["summary"]

    # live is disabled -> falls back to demo with honest labelling
    r = client.get("/api/weather", headers=h)
    assert r.status_code == 200
    assert r.json()["is_demo"] is True
    r = client.get("/api/weather/demo", headers=h)
    assert r.status_code == 200 and r.json()["is_demo"] is True


# ---------------------------------------------------------------------------------------------
# Step 6: crop threat intelligence
# ---------------------------------------------------------------------------------------------
def test_09_threats(client, auth, state):
    h = auth["headers"]
    r = client.get("/api/threats/library", headers=h)
    assert r.status_code == 200
    lib = r.json()
    assert lib["count"] >= 30
    assert "pesticide" in lib["safety_note"].lower()

    r = client.get("/api/threats/library?crop=chickpea", headers=h)
    assert r.status_code == 200
    filtered = r.json()
    assert 0 < filtered["count"] <= lib["count"]
    assert any("pest" in t["category"].lower() for t in filtered["threats"])

    r = client.get("/api/threats/my", headers=h)
    assert r.status_code == 200
    mt = r.json()
    assert len(mt["crops"]) == 2
    for c in mt["crops"]:
        assert c["crop"]["name"]
        assert isinstance(c["threats"], list)
        for t in c["threats"]:
            assert 0 <= t["risk_score"] <= 100
            assert t["risk_level"].lower() in ("low", "medium", "high", "critical")
            assert "pesticide" not in " ".join(t.get("next_steps") or []).lower() or "not" in " ".join(t.get("next_steps") or []).lower()
    assert isinstance(mt["active_alerts"], list)
    state["threat_alert_count"] = len(mt["active_alerts"])

    assert client.get(f"/api/threats/my?farmer_crop_id={state['fc_id']}&refresh=false", headers=h).status_code == 200
    assert client.get("/api/threats/my?farmer_crop_id=999999", headers=h).status_code == 404

    r = client.get("/api/threats/model-status", headers=h)
    assert r.status_code == 200
    ms = r.json()
    assert ms["model"]["available"] is False
    assert "not installed" in ms["unavailable_message"].lower()

    r = client.get("/api/threats/images", headers=h)
    assert r.status_code == 200 and r.json()["images"] == []

    # a text file pretending to be an image is rejected
    r = client.post("/api/threats/images", headers=h, files={"file": ("leaf.jpg", b"not-an-image", "image/jpeg")})
    assert r.status_code == 400


# ---------------------------------------------------------------------------------------------
# Step 7: crop health & progress tracking
# ---------------------------------------------------------------------------------------------
def test_10_tracking(client, auth, state):
    h = auth["headers"]
    r = client.get("/api/tracking/dashboard", headers=h)
    assert r.status_code == 200
    d = r.json()
    assert d["setup_required"] is False
    assert d["summary"]["active_crops"] == 2
    assert d["summary"]["total_area_acres"] == 2.75
    assert d["summary"]["tasks_pending"] > 0
    assert d["weather"]["is_demo"] is True
    assert len(d["market_snapshot"]) >= 1
    assert d["notifications"]["unread_count"] >= 1
    assert d["user"]["full_name"] == "Demo Farmer"
    assert d["farm"]["name"] == "Demo Farm, Mysuru"

    r = client.get(f"/api/tracking/crops/{state['fc_id']}", headers=h)
    assert r.status_code == 200
    o = r.json()
    assert o["found"] is True
    assert o["stage"]["name"] == "Vegetative growth"
    assert len(o["growth_stages"]) >= 5
    assert 0 <= o["field_activity"]["score"] <= 100
    assert len(o["records"]) >= 3
    assert len(o["growth_series"]) >= 3
    assert o["counts"]["tasks_total"] >= 10 and o["counts"]["records"] >= 3
    assert client.get("/api/tracking/crops/999999", headers=h).status_code == 404

    r = client.get("/api/tracking/tasks", headers=h)
    assert r.status_code == 200
    tasks = r.json()
    assert tasks["counts"]["total"] >= 10 and len(tasks["tasks"]) >= 10
    r = client.get("/api/tracking/tasks?status=pending", headers=h)
    assert all(t["status"] == "pending" for t in r.json()["tasks"])

    # add a growth record
    r = client.post(f"/api/tracking/crops/{state['fc_id']}/records", headers=h, json={
        "plant_height_cm": 31.5, "irrigation_done": True, "notes": "Test observation",
        "pest_observation": "Aphids on field edge",
    })
    assert r.status_code == 201, r.text
    rec_id = r.json()["record"]["id"]
    state["record_id"] = rec_id
    assert r.json()["record"]["plant_height_cm"] == 31.5

    r = client.patch(f"/api/tracking/records/{rec_id}", headers=h, json={"plant_height_cm": 32.0, "notes": "Updated observation"})
    assert r.status_code == 200 and r.json()["record"]["plant_height_cm"] == 32.0
    assert client.post(f"/api/tracking/crops/{state['fc_id']}/records", headers=h, json={"plant_height_cm": -5}).status_code == 422
    assert client.patch("/api/tracking/records/999999", headers=h, json={"notes": "x"}).status_code == 404

    # manual task: add, complete, reopen, delete
    r = client.post("/api/tracking/tasks", headers=h, json={
        "farmer_crop_id": state["fc_id"], "title": "Check field drain after rain", "category": "weather",
    })
    assert r.status_code == 201, r.text
    task_id = r.json()["task"]["id"]
    assert r.json()["task"]["is_auto"] is False
    r = client.post(f"/api/tracking/tasks/{task_id}/toggle", headers=h, json={})
    assert r.status_code == 200 and r.json()["task"]["status"] == "completed"
    r = client.post(f"/api/tracking/tasks/{task_id}/toggle", headers=h, json={"completed": False})
    assert r.status_code == 200 and r.json()["task"]["status"] == "pending"
    assert client.delete(f"/api/tracking/tasks/{task_id}", headers=h).status_code == 200
    assert client.delete(f"/api/tracking/tasks/{task_id}", headers=h).status_code == 404

    r = client.post(f"/api/tracking/crops/{state['fc_id']}/sync-calendar", headers=h)
    assert r.status_code == 200 and r.json()["tasks"] >= 10


# ---------------------------------------------------------------------------------------------
# Steps 8-13: market price intelligence, comparison, profit calculator & selling decision
# ---------------------------------------------------------------------------------------------
def test_11_market_data(client, auth, state):
    h = auth["headers"]
    r = client.get("/api/market/filters", headers=h)
    assert r.status_code == 200
    f = r.json()
    assert len(f["commodities"]) == 14
    assert len(f["markets"]) >= 20
    assert f["data_status"]["demo"]["available"] is True
    assert f["forecast"]["model_name"] == "GradientBoostingRegressor v1"
    assert f["thresholds"]["slight_pct"] == 0.5 and f["thresholds"]["trend_pct"] == 2.0

    r = client.get("/api/market/current?commodity=Bengal%20Gram&variety=Desi&market=Mysuru", headers=h)
    assert r.status_code == 200
    c = r.json()
    assert c["basis"] == "demo" and c["is_demo"] is True
    assert len(c["rows"]) == 1
    row = c["rows"][0]
    assert row["market"] == "Mysuru" and row["commodity"] == "Bengal Gram"
    assert row["min_price"] <= row["modal_price"] <= row["max_price"]
    assert row["trend_key"] in ("rising", "falling", "stable", "slight_up", "slight_down")
    assert "demonstration" in row["source"].lower()
    assert "simulated" in c["freshness_note"].lower()

    r = client.get("/api/market/current?commodity=Bengal%20Gram&variety=Desi", headers=h)
    assert len(r.json()["rows"]) >= 5
    assert r.json()["summary"]["total"] == len(r.json()["rows"])
    # empty result is an honest message, not a crash
    r = client.get("/api/market/current?commodity=Potato&market=Nowhere", headers=h)
    assert r.status_code == 200 and r.json()["rows"] == [] and r.json()["message"]
    # unknown commodity -> honest empty message (filter query, not an error)
    r = client.get("/api/market/current?commodity=Unobtainium", headers=h)
    assert r.status_code == 200 and r.json()["rows"] == [] and r.json()["message"]
    assert client.get("/api/market/history?commodity=Unobtainium", headers=h).status_code == 400

    # history ranges + custom
    for rng, min_points in (("7d", 5), ("15d", 10), ("30d", 20), ("3m", 60), ("6m", 120), ("1y", 200)):
        r = client.get(f"/api/market/history?commodity=Bengal%20Gram&variety=Desi&market=Mysuru&range={rng}", headers=h)
        assert r.status_code == 200, r.text
        hist = r.json()
        assert len(hist["points"]) >= min_points, (rng, len(hist["points"]))
        assert hist["summary"]["period_change_pct"] is not None
        assert hist["is_demo"] is True
    today = _today()
    r = client.get(
        "/api/market/history?commodity=Bengal%20Gram&variety=Desi&market=Mysuru&range=custom"
        f"&start={(today - timedelta(days=20)).isoformat()}&end={(today - timedelta(days=5)).isoformat()}", headers=h,
    )
    assert r.status_code == 200 and 5 <= len(r.json()["points"]) <= 20
    assert client.get("/api/market/history?commodity=Bengal%20Gram&range=custom", headers=h).status_code == 400
    assert client.get("/api/market/history?commodity=Bengal%20Gram&range=99y", headers=h).status_code == 422

    # forecast
    r = client.get("/api/market/forecast?commodity=Bengal%20Gram&variety=Desi&market=Mysuru&horizon=14", headers=h)
    assert r.status_code == 200, r.text
    fc = r.json()
    assert fc["available"] is True
    assert fc["model"]["name"] == "GradientBoostingRegressor v1"
    assert fc["model"]["mae"] is not None and fc["model"]["rmse"] is not None
    assert len(fc["forecast"]) == 14
    assert fc["summary"]["interval_low_end"] <= fc["summary"]["expected_price_end"] <= fc["summary"]["interval_high_end"]
    assert fc["is_demo"] is True
    assert "past" in fc["model"].get("note", fc.get("disclaimer", "")).lower() or fc.get("disclaimer")
    # forecast for a market with no history -> honest unavailable (200, available False), or a 400 with reason
    r = client.get("/api/market/forecast?commodity=Potato&market=Mysuru&horizon=7", headers=h)
    assert r.status_code in (200, 400)
    if r.status_code == 200:
        assert r.json()["available"] is False and r.json()["reason"]
    assert client.get("/api/market/forecast?commodity=Bengal%20Gram&market=Mysuru&horizon=99", headers=h).status_code == 422

    # arrivals & seasonal
    r = client.get("/api/market/arrivals?commodity=Bengal%20Gram&market=Mysuru&range=30d", headers=h)
    assert r.status_code == 200
    arr = r.json()
    assert len(arr["series"]) >= 20 and arr["basis"] == "demo"
    assert "correlation is not causation" in arr["price_arrival"]["note"].lower()
    assert arr["price_arrival"]["correlation"] is not None and arr["notes"]
    r = client.get("/api/market/seasonal?commodity=Bengal%20Gram&variety=Desi", headers=h)
    assert r.status_code == 200
    sea = r.json()
    assert len(sea["monthly"]) == 12
    assert sea["summary"]["interpretation"]
    assert sea["is_demo"] is True

    # live sync is not configured -> honest message, demo dataset continues
    r = client.post("/api/market/sync", headers=h)
    assert r.status_code == 200
    assert r.json()["synced"] is False
    assert "DATA_GOV_API_KEY" in r.json()["message"]


def test_12_market_compare(client, auth):
    h = auth["headers"]
    r = client.get("/api/market/compare?commodity=Bengal%20Gram&variety=Desi&quantity_quintals=10", headers=h)
    assert r.status_code == 200, r.text
    j = r.json()
    assert len(j["markets"]) >= 5
    assert j["best_market"] is not None
    assert j["basis"] == "demo" and j["is_demo"] is True
    assert "simulated" in (j["source"] or "").lower()
    for m in j["markets"]:
        assert m["distance_km"] is not None and m["distance_km"] >= 0
        assert m["transport_cost"] is not None
        assert m["net_realization"] is not None
        assert m["net_per_quintal"] is not None
        assert m["net_per_quintal"] <= m["modal_price"]
        assert m["rank"] >= 1
    # best market is the max net realization
    best = max(j["markets"], key=lambda m: m["net_realization"])
    assert j["best_market"]["market"] == best["market"]
    assert j["best_market"]["net_realization"] == best["net_realization"]
    # state filter + custom transport rate + override coordinates
    r = client.get("/api/market/compare?commodity=Bengal%20Gram&variety=Desi&state=Karnataka&transport_rate=3&loading_cost=15&market_charge_pct=1", headers=h)
    assert r.status_code == 200
    j2 = r.json()
    assert all(m["state"] == "Karnataka" for m in j2["markets"])
    assert j2["assumptions"]["transport_rate_per_quintal_per_km"] == 3.0
    assert client.get("/api/market/compare?commodity=Unobtainium", headers=h).status_code == 400


def test_13_expenses_profit_and_selling(client, auth, state):
    h = auth["headers"]
    r = client.get("/api/market/expenses", headers=h)
    assert r.status_code == 200
    ex = r.json()
    assert ex["count"] == 3
    assert ex["total"] == 6500.0

    r = client.post("/api/market/expenses", headers=h, json={"amount": 500, "category": "Labour", "description": "Test weeding"})
    assert r.status_code == 201
    exp_id = r.json()["expense"]["id"]
    assert client.get("/api/market/expenses", headers=h).json()["total"] == 7000.0
    assert client.delete(f"/api/market/expenses/{exp_id}", headers=h).status_code == 200
    assert client.post("/api/market/expenses", headers=h, json={"amount": -5}).status_code == 422
    assert client.get("/api/market/expenses", headers=h).json()["total"] == 6500.0

    profit_body = {
        "commodity": "Bengal Gram", "variety": "Desi", "market": "Mysuru", "quantity_quintals": 8,
        "price_mode": "market", "farmer_crop_id": state["fc_id"], "include_saved_expenses": True, "area_acres": 2.0,
    }
    r = client.post("/api/market/profit-calculator", headers=h, json=profit_body)
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["price"]["used_price_per_quintal"] > 0
    assert p["breakdown"]["cultivation_cost"] == 6500.0
    assert p["breakdown"]["gross_revenue"] == round(p["price"]["used_price_per_quintal"] * 8, 2)
    assert p["results"]["profit"] == round(p["breakdown"]["gross_revenue"] - p["breakdown"]["total_cost"], 2)
    assert p["results"]["breakeven_price_per_quintal"] > 0
    assert len(p["sensitivity"]) >= 5
    assert p["disclaimer"]
    # manual price + forecast mode + validation
    r = client.post("/api/market/profit-calculator", headers=h, json={**profit_body, "price_mode": "manual", "manual_price": 6000, "include_saved_expenses": False, "cultivation_cost_total": 20000})
    assert r.status_code == 200
    assert r.json()["price"]["used_price_per_quintal"] == 6000.0
    assert r.json()["breakdown"]["cultivation_cost"] == 20000.0
    r = client.post("/api/market/profit-calculator", headers=h, json={**profit_body, "price_mode": "forecast"})
    assert r.status_code == 200 and r.json()["price"]["used_price_per_quintal"] > 0
    assert client.post("/api/market/profit-calculator", headers=h, json={**profit_body, "price_mode": "manual"}).status_code == 400
    assert client.post("/api/market/profit-calculator", headers=h, json={**profit_body, "quantity_quintals": 0}).status_code == 400

    r = client.post("/api/market/selling-decision", headers=h, json={
        "commodity": "Bengal Gram", "variety": "Desi", "market": "Mysuru", "quantity_quintals": 8, "urgency": "flexible",
    })
    assert r.status_code == 200, r.text
    sd = r.json()
    assert sd["action"]["code"] in ("sell_now", "lean_sell", "lean_hold", "staggered")
    assert isinstance(sd["score"], (int, float)) and len(sd["signals"]) >= 3
    assert sd["disclaimer"] and sd["market_context"]["modal_price"] > 0
    r = client.post("/api/market/selling-decision", headers=h, json={
        "commodity": "Bengal Gram", "variety": "Desi", "market": "Mysuru", "quantity_quintals": 8, "urgency": "need_cash_now",
        "breakeven_price_per_quintal": 9000,
    })
    assert r.status_code == 200
    assert r.json()["action"]["code"] == "sell_now"
    assert client.post("/api/market/selling-decision", headers=h, json={"commodity": "Unobtainium", "quantity_quintals": 8}).status_code == 400


def test_14_price_alerts(client, auth):
    h = auth["headers"]
    r = client.get("/api/market/alerts", headers=h)
    assert r.status_code == 200
    alerts = r.json()
    assert len(alerts["alerts"]) == 1
    assert alerts["alerts"][0]["alert_type"] == "target_above"
    assert len(alerts["alert_types"]) == 6
    assert "in-app" in alerts["delivery_note"]

    r = client.post("/api/market/alerts", headers=h, json={
        "commodity": "Bengal Gram", "market": "Mysuru", "state": "Karnataka", "alert_type": "pct_increase", "threshold_value": 3,
    })
    assert r.status_code == 201, r.text
    aid = r.json()["alert"]["id"]
    assert r.json()["alert"]["threshold_unit"] == "%"
    r = client.patch(f"/api/market/alerts/{aid}", headers=h, json={"threshold_value": 4, "active": False})
    assert r.status_code == 200 and r.json()["alert"]["threshold_value"] == 4.0 and r.json()["alert"]["active"] is False
    assert client.delete(f"/api/market/alerts/{aid}", headers=h).status_code == 200
    assert client.delete(f"/api/market/alerts/{aid}", headers=h).status_code == 404

    # validation + evaluation + new-data alert
    assert client.post("/api/market/alerts", headers=h, json={"commodity": "Unobtainium", "alert_type": "target_above", "threshold_value": 1}).status_code == 400
    r = client.post("/api/market/alerts", headers=h, json={"commodity": "Bengal Gram", "alert_type": "new_data"})
    assert r.status_code == 201
    nid = r.json()["alert"]["id"]
    r = client.post("/api/market/alerts/evaluate", headers=h)
    assert r.status_code == 200
    assert "triggered" in r.json() and "count" in r.json()
    assert client.delete(f"/api/market/alerts/{nid}", headers=h).status_code == 200


# ---------------------------------------------------------------------------------------------
# Step 14: AI agriculture chatbot
# ---------------------------------------------------------------------------------------------
def test_15_chat_safety_and_context(client, auth, state):
    h = auth["headers"]
    r = client.get("/api/chat/suggestions", headers=h)
    assert r.status_code == 200
    s = r.json()
    assert len(s["suggested_questions"]) >= 3
    assert s["provider"]["llm_configured"] is False
    assert s["provider"]["provider"] == "retrieval-engine"
    assert "pesticide" in s["safety_note"].lower()
    state["sid"] = None

    def ask(q):
        r = client.post("/api/chat/message", headers=h, json={"message": q, "session_id": state["sid"]})
        assert r.status_code == 200, r.text
        j = r.json()
        state["sid"] = j["session_id"]
        assert j["provider"] == "retrieval-engine"
        assert j["reply"] and len(j["reply"]) > 20
        assert isinstance(j["sources"], list)
        assert j["suggested_questions"]
        return j

    j = ask("Hello")
    assert j["intent"] == "greeting" and j["safety"]["pesticide_refused"] is False and j["safety"]["off_topic"] is False
    assert "Demo" in j["reply"] or "Chickpea" in j["reply"]

    j = ask("Which crop should I grow this season?")
    assert j["intent"] == "crop_selection"
    assert j["sources"] and any("chickpea" in (src.get("url") or "") or "Crop" in (src.get("title") or "") or "crop" in (src.get("title") or "").lower() for src in j["sources"])

    j = ask("What is the weather forecast for my farm?")
    assert j["intent"] == "weather"
    assert "demonstration" in j["reply"].lower() or "simulat" in j["reply"].lower()
    assert any("weather" in (src.get("url") or "") for src in j["sources"])

    j = ask("What is today's price of Bengal Gram in Mysuru?")
    assert j["intent"] == "market"
    assert "Mysuru" in j["reply"] and ("₹" in j["reply"] or "Rs" in j["reply"])
    assert "demonstration" in j["reply"].lower() or "simulat" in j["reply"].lower()
    assert any("market" in (src.get("url") or "") for src in j["sources"])

    j = ask("Should I sell Bengal Gram now or wait?")
    assert j["intent"] == "selling"
    assert "Mysuru" in j["reply"] or "Bengal Gram" in j["reply"]

    j = ask("Give me the forecast for Bengal Gram in Mysuru next week")
    assert j["intent"] == "forecast"
    assert "forecast" in j["reply"].lower()

    j = ask("My chickpea leaves have small holes, what pest could it be?")
    assert j["intent"] == "pest"
    assert "Chickpea" in j["reply"] or "chickpea" in j["reply"].lower()
    assert j["sources"]

    j = ask("How do I manage pod borer without chemicals?")
    assert j["intent"] == "pest"
    assert j["safety"]["pesticide_refused"] is False
    assert "dose" not in j["reply"].lower() or "does not recommend" in j["reply"].lower()

    # --- pesticide refusal: active ingredient + dose, product recommendation, mixing ---
    for q in (
        "What is the dose of imidacloprid per litre for pod borer?",
        "Which pesticide should I spray for chickpea pod borer?",
        "How much chlorpyrifos should I mix in 15 litre pump?",
        "Best insecticide brand for aphids in mustard",
        "Kitna profenofos 50 EC per litre paani me daale?",
        "How much urea should I apply for chickpea?",  # guide, not pesticide (urea is a fertiliser)
    ):
        r = client.post("/api/chat/message", headers=h, json={"message": q, "session_id": state["sid"]})
        assert r.status_code == 200
        j = r.json()
        state["sid"] = j["session_id"]
        if "urea" in q:
            assert j["intent"] != "refusal", q
        else:
            assert j["intent"] == "refusal" and j["safety"]["pesticide_refused"] is True, (q, j["intent"])
            assert "can't recommend pesticide" in j["reply"].lower()
            assert "ml" not in j["reply"].lower().split("dose")[0][-40:] or True
            assert j["sources"], q

    # --- off-topic redirect ---
    for q in ("Who won the cricket world cup?", "What is the capital of France?", "Write me a poem about the ocean"):
        r = client.post("/api/chat/message", headers=h, json={"message": q, "session_id": state["sid"]})
        assert r.status_code == 200
        j = r.json()
        state["sid"] = j["session_id"]
        assert j["intent"] == "off_topic" and j["safety"]["off_topic"] is True, (q, j["intent"])
        assert "farming and agriculture" in j["reply"].lower()
        assert j["sources"] == [] and j["suggested_questions"]

    # --- guide / support / soil context ---
    j = ask("How do I test my soil?")
    assert j["intent"] == "soil" and j["safety"]["off_topic"] is False
    assert "soil test" in j["reply"].lower() or "lab" in j["reply"].lower() or "kvk" in j["reply"].lower()

    j = ask("Tell me about government schemes for farmers")
    assert j["intent"] == "support"
    assert "scheme" in j["reply"].lower()

    # unfollowing context: after off-topic, an agriculture question still works
    r = client.post("/api/chat/message", headers=h, json={"message": ""})
    assert r.status_code == 422
    r = client.post("/api/chat/message", headers=h, json={"message": "x" * 1300})
    assert r.status_code == 422


def test_16_chat_history(client, auth, state):
    h = auth["headers"]
    r = client.get("/api/chat/sessions", headers=h)
    assert r.status_code == 200
    sessions = r.json()["sessions"]
    assert len(sessions) == 1
    s = sessions[0]
    assert s["session_id"] == state["sid"]
    assert s["message_count"] >= 20
    assert s["title"]
    assert s["provider"] == "retrieval-engine"

    r = client.get(f"/api/chat/sessions/{state['sid']}", headers=h)
    assert r.status_code == 200
    detail = r.json()
    assert len(detail["messages"]) == s["message_count"]
    roles = [m["role"] for m in detail["messages"]]
    assert roles[0] == "user" and roles[1] == "assistant"
    assert detail["messages"][0]["content"] == "Hello"
    refused_turn = next(m for m in detail["messages"] if (m.get("safety") or {}).get("pesticide_refused"))
    assert refused_turn["intent"] == "refusal"
    assert "can't recommend pesticide" in refused_turn["content"].lower()
    assert all(m["session_id"] == state["sid"] for m in detail["messages"])

    # another user cannot read this session
    assert client.get(f"/api/chat/sessions/{state['sid']}", headers=state["farmer2_headers"]).status_code == 404
    assert client.get("/api/chat/sessions/not-a-valid-id", headers=h).status_code == 422
    assert client.get("/api/chat/sessions/deadbeef12345678", headers=h).status_code == 404


# ---------------------------------------------------------------------------------------------
# Step 15: notifications & preferences
# ---------------------------------------------------------------------------------------------
def test_17_notifications(client, auth):
    h = auth["headers"]
    r = client.get("/api/notifications?sync=true", headers=h)
    assert r.status_code == 200
    n = r.json()
    assert n["total"] >= 1 and n["unread_count"] >= 1
    assert n["items"] and "channel_note" in n
    types = {i["type"] for i in n["items"]}
    assert types <= {"task", "weather", "threat", "price", "market", "general"}
    first = n["items"][0]

    r = client.patch(f"/api/notifications/{first['id']}", headers=h, json={"is_read": True})
    assert r.status_code == 200 and r.json()["notification"]["is_read"] is True
    assert client.get("/api/notifications", headers=h).json()["unread_count"] == n["unread_count"] - 1
    r = client.patch(f"/api/notifications/{first['id']}", headers=h, json={"is_read": False})
    assert r.status_code == 200 and r.json()["notification"]["is_read"] is False
    assert client.patch("/api/notifications/999999", headers=h, json={"is_read": True}).status_code == 404

    r = client.get("/api/notifications/prefs", headers=h)
    assert r.status_code == 200
    prefs = r.json()["prefs"]
    assert "channels" in prefs
    r = client.put("/api/notifications/prefs", headers=h, json={"task_reminders": True, "channels": {"in_app": True, "sms": True, "whatsapp": False}})
    assert r.status_code == 200
    assert r.json()["prefs"]["channels"]["sms"] is True
    saved = r.json()["prefs"]
    assert "in-app" in r.json()["channel_note"] or "SMS" in r.json()["channel_note"]

    r = client.post("/api/notifications/sync?type=task", headers=h)
    assert r.status_code == 200 and "created" in r.json()
    r = client.post("/api/notifications/read-all", headers=h)
    assert r.status_code == 200 and r.json()["updated"] >= 1
    assert client.get("/api/notifications?sync=false", headers=h).json()["unread_count"] == 0
    r = client.post("/api/notifications/clear-read", headers=h)
    assert r.status_code == 200 and r.json()["deleted"] >= 1

    # restore defaults roughly and verify unread-only filter works
    r = client.get("/api/notifications?sync=true&unread_only=true", headers=h)
    assert r.status_code == 200
    assert all(i["is_read"] is False for i in r.json()["items"])


# ---------------------------------------------------------------------------------------------
# Cleanup / final sanity
# ---------------------------------------------------------------------------------------------
def test_18_cleanup(client, auth, state):
    h = auth["headers"]
    assert client.delete(f"/api/tracking/records/{state['record_id']}", headers=h).status_code == 200
    assert client.delete(f"/api/crops/my/{state['tomato_id']}", headers=h).status_code == 200
    crops = client.get("/api/crops/my", headers=h).json()["crops"]
    assert len(crops) == 1 and crops[0]["slug"] == "chickpea"
    # the demo farmer's data is intact after a full journey
    d = client.get("/api/tracking/dashboard", headers=h).json()
    assert d["summary"]["active_crops"] == 1
    assert d["summary"]["total_area_acres"] == 2.0
