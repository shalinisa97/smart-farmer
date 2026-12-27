"""Smart Farmer FastAPI application entry point.

Run locally:
    .venv\\Scripts\\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000

In development the React app runs on http://localhost:5173 and proxies /api to this server.
After `npm run build` in frontend/, this server also serves the built single-page app at
http://127.0.0.1:8000/.
"""
from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.core.config import ROOT_DIR, settings
from backend.database.base import Base
from backend.database.seed import ensure_demo_market, seed_catalog, seed_demo
from backend.database.session import SessionLocal, engine
from backend.routes import auth, chat, crops, farms, market, meta, notifications, threats, tracking, weather

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("smart_farmer")

FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"


def run_startup_seed() -> None:
    """Create tables and seed the catalogue, demonstration market dataset and demo farmer."""
    started = time.time()
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        count = seed_catalog(db)
        logger.info("Crop catalogue ready: %s crops", count)
        stats = ensure_demo_market(db)
        if stats.get("prices_inserted") or stats.get("arrivals_inserted"):
            logger.info(
                "Market demo dataset extended: %s price rows, %s arrival rows",
                stats.get("prices_inserted"), stats.get("arrivals_inserted"),
            )
        demo = seed_demo(db)
        if demo.get("seeded"):
            logger.info("Demo farmer ready (%s)", demo.get("email"))
    logger.info("Startup seeding finished in %.1fs", time.time() - started)


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        run_startup_seed()
    except Exception:  # pragma: no cover - startup diagnostics
        logger.exception("Startup seeding failed; the API will start but some data may be missing")
    yield


app = FastAPI(
    title=settings.app_name,
    description=(
        "Smart Farmer — From Seed Selection to Smart Selling. Agriculture advisory API covering farm profiles, "
        "crop suitability, cultivation guides, weather intelligence, crop threat intelligence, crop health tracking, "
        "market price intelligence, profit tools and a grounded agriculture chatbot. Demo data is always labelled."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for module in (meta, auth, farms, crops, weather, threats, tracking, market, chat, notifications):
    app.include_router(module.router)

# Uploaded leaf photos (served from the configured uploads directory).
try:
    app.mount("/uploads", StaticFiles(directory=str(settings.uploads_path)), name="uploads")
except Exception:  # pragma: no cover
    logger.warning("Could not mount uploads directory")


def _mount_frontend() -> None:
    """Serve the built React app (frontend/dist) when it exists, including client-side routes."""
    index_file = FRONTEND_DIST / "index.html"
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str, request: Request):
        if full_path.startswith("api/") or full_path == "api":
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        if not index_file.exists():
            if full_path in ("", "index.html"):
                return JSONResponse(
                    {
                        "app": "Smart Farmer API",
                        "message": "The frontend build was not found. Run `npm run build` in frontend/ and reload, or use the Vite dev server on http://localhost:5173.",
                        "docs": "/docs",
                        "health": "/api/health",
                    }
                )
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        candidate = (FRONTEND_DIST / full_path).resolve()
        try:
            candidate.relative_to(FRONTEND_DIST.resolve())
        except ValueError:
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        if full_path and candidate.is_file() and candidate.name != "index.html":
            return FileResponse(candidate)
        return FileResponse(index_file, headers={"Cache-Control": "no-cache"})


_mount_frontend()
