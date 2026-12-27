"""Pytest configuration for Smart Farmer backend tests.

Uses a throw-away SQLite database, offline weather (labelled demonstration forecast) and no LLM key
so the full 15-step journey can be exercised deterministically.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

TEST_DB = Path(os.environ.get("SMART_FARMER_TEST_DB", str(Path(__file__).parent / "_test_smart_farmer.db")))
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["WEATHER_LIVE_ENABLED"] = "false"
os.environ["MARKET_LIVE_ENABLED"] = "false"
os.environ["DATA_GOV_API_KEY"] = ""
os.environ["LLM_API_KEY"] = ""
os.environ["SEED_DEMO_USER"] = "true"
os.environ["ENVIRONMENT"] = "test"

from fastapi.testclient import TestClient  # noqa: E402

from backend.main import app, run_startup_seed  # noqa: E402


@pytest.fixture(scope="session")
def client():
    if TEST_DB.exists():
        TEST_DB.unlink()
    run_startup_seed()
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def auth(client):
    r = client.post("/api/auth/login", json={"email": "demo@smartfarmer.in", "password": "Smart@123"})
    assert r.status_code == 200, r.text
    data = r.json()
    return {"token": data["access_token"], "user": data["user"], "headers": {"Authorization": f"Bearer {data['access_token']}"}}


@pytest.fixture(scope="session")
def state():
    return {}
