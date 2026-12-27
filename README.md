# Smart Farmer — From Seed Selection to Smart Selling

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/shalinisa97/smart-farmer)

An end-to-end, farmer-first decision-support web app: pick a crop, follow a stage-wise guide, watch weather and crop threats, track field progress, understand mandi prices, compare markets after real transport costs, estimate profit, and ask an agriculture-only assistant.

> **Decision support, not a guarantee.** Every estimate (yield, price, profit, forecast, threat risk) is clearly labelled, and the app advises confirming field decisions with a KVK or agriculture officer. It does not give pesticide product names or chemical doses.

---

## Live locally

| | |
|---|---|
| **App URL** | http://127.0.0.1:8000 |
| **Demo login** | `demo@smartfarmer.in` / `Smart@123` |
| **API health** | http://127.0.0.1:8000/api/health |
| **API docs (Swagger)** | http://127.0.0.1:8000/docs |

The FastAPI backend serves the production build (`frontend/dist`) and the API on the same origin, so only one process is needed. The site runs on this machine; see **Deploy** below for the public link and permanent hosting.

**GitHub Pages (live now):** https://shalinisa97.github.io/smart-farmer/ - the React app is served by GitHub Pages (`docs/`, built with `VITE_BASE_PATH=/smart-farmer/` and `VITE_API_BASE_URL` pointing at the running API server). Demo login: `demo@smartfarmer.in` / `Smart@123`. This Pages build currently calls the backend through a temporary Cloudflare tunnel to the local server, so it is reachable only while that server and tunnel are running; deploy the backend on Render (Option A) for a permanent link.

---

## Deploy

The repo is at **https://github.com/shalinisa97/smart-farmer** and already contains everything needed for a single-service deploy: the prebuilt React app (`frontend/dist` is committed), the FastAPI backend, `render.yaml` and a `Dockerfile`.

**On first boot the backend creates and seeds its own database** (~10 seconds: crop catalogue, demo market dataset, demo farmer). No manual migration step is needed. `DATA_GOV_API_KEY` and `LLM_API_KEY` are optional — without them the app uses the clearly-labelled demonstration market data and the retrieval-engine assistant.

### Option A — Render Blueprint (free, recommended)

1. Open the one-click deploy link: **https://render.com/deploy?repo=https://github.com/shalinisa97/smart-farmer** (or sign in at https://dashboard.render.com and choose **New → Blueprint**, then connect `shalinisa97/smart-farmer`).
2. Authorize Render's GitHub app if asked, review the plan, and click **Deploy Blueprint**.
3. Render reads `render.yaml`: one free Python web service (`smart-farmer`, region Singapore), build `pip install -r backend/requirements.txt`, start `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`, health check `/api/health`, auto-deploy on every push to `main`.
4. No secrets are required to deploy: `SECRET_KEY` is generated automatically, and the app starts with clearly-labelled demo market data and the retrieval-engine assistant. Later, under the service's **Environment** tab, you can optionally add `DATA_GOV_API_KEY` (live mandi prices) and `LLM_API_KEY` (LLM phrasing).
5. Open the service's `onrender.com` URL and sign in with the demo account.

Notes: the Render free plan spins down after idle time and wakes on the next request; the local SQLite database is ephemeral on Render and resets to the seeded state whenever the service is redeployed or restarted.

### Option B — Docker (any container host)

```powershell
docker build -t smart-farmer .
docker run -p 8000:8000 -e PORT=8000 -e SECRET_KEY=change-me smart-farmer
# http://127.0.0.1:8000
```

Works on Railway, Fly.io, Koyeb, Google Cloud Run and any other host that runs a Dockerfile. Pass `-e DATABASE_URL=...` to attach an external database if you need data to persist.

### Option C — Any Python host

Run `pip install -r backend/requirements.txt` then `uvicorn backend.main:app --host 0.0.0.0 --port $PORT` from the repo root.

### Option D - GitHub Pages frontend + separate API server

GitHub Pages is configured to serve the static frontend from `main` / `docs` at **https://shalinisa97.github.io/smart-farmer/**. To rebuild it against a different backend origin:

```powershell
cd frontend
$env:VITE_BASE_PATH = '/smart-farmer/'
$env:VITE_API_BASE_URL = 'https://your-api-service.onrender.com'
npx vite build --outDir dist-pages --emptyOutDir
```

Copy the contents of `frontend/dist-pages` into `docs/` (keeping `verification.md` and `.nojekyll`), copy `docs/index.html` to `docs/404.html` for client-side route fallback, then commit and push. Add the frontend origin (`https://shalinisa97.github.io`) to the backend's `CORS_ORIGINS` env var if you override it; it is already in the default list. The standard `frontend/dist` build remains same-origin for Render/Docker and is unaffected.

### Optional: temporary public link without hosting

A Cloudflare quick tunnel can expose the local server for a demo: `cloudflared tunnel --url http://127.0.0.1:8000 --protocol http2` (the URL is printed at startup). It is ephemeral and only reachable while the local server and tunnel are running, so use Render or Docker for a lasting link.

---

## What is in the app

17 pages/routes, all behind a soft coffee/cream/beige editorial design system (Poppins headings, Inter body):

- **Public:** Home `/`, About `/about`, Register `/register`, Login `/login`
- **Farmer tools (signed in):** Dashboard `/dashboard`, Farm Profile `/farm-profile`, Smart Crop Selection `/crop-selection`, Cultivation Guide `/guide` + `/guide/:id`, Weather Intelligence `/weather`, Crop Threat Intelligence `/threats`, Crop Health & Progress Tracking `/tracking` + `/tracking/:id`, Market Price Intelligence `/market`, Market Comparison `/compare`, Profit Calculator `/profit-calculator`, AI Chatbot `/chat`, Notifications `/notifications`, Profile & Settings `/profile`
- **Extras:** `/cultivation-guide/*` redirects to `/guide/*`; unknown URLs show a calm 404 page.

**Market module:** current prices, history charts, % change bands (Stable ±0.5%, Slightly ±0.5–2%, Rising/Falling beyond ±2%), arrivals, seasonal analysis, multi-market comparison with distance / transport / loading / market charges and net realisation, ML price forecast (scikit-learn `GradientBoostingRegressor`, chronological train/test split, MAE/RMSE, 80% uncertainty band, 1–30 day horizon), price alerts (in-app only), selling-decision assistant (six weighted signals), and a profit calculator with saved expenses.

**Assistant:** agriculture-only and context-aware. Retrieves from Smart Farmer's own crop guides, threat library, weather and market knowledge and shows its sources. Refuses pesticide product/dose questions and redirects off-topic chat. Uses an optional LLM for phrasing only when `LLM_API_KEY` is set; otherwise a deterministic retrieval engine answers.

---

## Run it

Requirements: Python 3.12 (a `.venv` already exists), Node.js 18+ for rebuilding the frontend.

```powershell
# 1) From the project root — API + built frontend
$env:PYTHONIOENCODING='utf-8'
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000

# 2) Optional: rebuild the frontend after changes
cd frontend
npm run build            # outputs frontend/dist, served automatically by the backend

# 3) Optional: frontend dev server with hot reload (proxies /api and /uploads to :8000)
npm run dev              # http://127.0.0.1:5173
```

Backend tests (18 tests):

```powershell
$env:PYTHONIOENCODING='utf-8'
.venv\Scripts\python.exe -m pytest backend/tests -q
```

---

## Configuration (optional keys)

All secrets live in a `.env` file in the **project root** (see `.env.example`) and are read only by the backend. Nothing is hard-coded in the frontend. The app works without any key, and every fallback is labelled in the UI.

| Variable | Effect when set | When unset (default) |
|---|---|---|
| `DATA_GOV_API_KEY` | Ingests live AGMARKNET mandi prices from data.gov.in | Market pages use the clearly-labelled demonstration dataset |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` | Optional LLM phrasing over retrieved passages in the assistant | Deterministic retrieval engine answers, with sources |
| `SECRET_KEY` | JWT signing secret — change for any real deployment | Development default |
| `DATABASE_URL` | Alternate SQLAlchemy database | SQLite `backend/smart_farmer.db` (WAL mode) |
| `WEATHER_LIVE_ENABLED` | Live Open-Meteo forecast (no key needed) | Falls back to a labelled demo forecast |
| `DISEASE_MODEL_PATH`, `DISEASE_LABELS_PATH` | Optional leaf-image classifier | Photo uploads are stored and marked `model_unavailable` — no diagnosis is claimed |

---

## Data & honesty notes

- **Demo farmer** ("Demo Farmer", Demo Farm in Hadinaru, Mysuru, Karnataka): 1 active chickpea crop on 2.0 acres, 14 calendar tasks (10 pending, 2 overdue), 3 growth records, 3 saved expenses (₹6,500), 1 price alert, 7 unread notifications, 3 active threat watch items, 0 chat sessions.
- **Weather** is live from Open-Meteo for the farm's coordinates when the network allows; otherwise a demo forecast is shown and labelled.
- **Market prices** are a simulated demonstration dataset unless `DATA_GOV_API_KEY` is configured. Forecasts are statistical estimates, not guaranteed prices.
- **Threat risks** are indicators from crop stage + weather + a curated IPM knowledge base, not a confirmed diagnosis.
- **GPS coordinates are not soil analysis.** Soil type, pH and water availability come from what the farmer enters.
- **Notifications are in-app only.** SMS / WhatsApp / email channels are shown as unavailable and cannot be switched on.
- **Demo data is reset-friendly:** the bundled database started from a pristine seeded state; any test accounts or changes are local to this machine.

---

## Project layout

```
backend/          FastAPI app: core/ (config, DB, security), models/, schemas/, routes/, services/, tests/
frontend/         React + Vite app: src/pages, src/components, src/context, src/hooks, src/services, src/utils, public/
data/             Curated agriculture knowledge: crops, guides, threats, market seed data
ml/               Forecast / image-model notes and artifacts location
scripts/          Helper scripts (e.g. fetch_images.py)
```

## Verified before hand-off

- Route smoke across all 26 routes at 1440, 390, 820 and 1024 px widths: 0 console errors, 0 failed API calls, 0 horizontal overflow.
- 23-step end-to-end click-through (Playwright + Chrome): login guard, demo login, dashboard, farm profile, crop selection + comparison, guide, weather, threats, tracking task toggle, market tabs (history / forecast / arrivals / alerts), alerts create+delete, market comparison + selling check, profit calculator + expenses, assistant (grounded answer, pesticide refusal, off-topic redirect, history, delete), notifications (read/unread, prefs save/persist/restore), profile (validation, save, password rules, embedded prefs, logout), and a brand-new farmer registering, creating a farm, adding a top crop, and receiving its guide and calendar.
- Backend pytest suite: 18 passed.
