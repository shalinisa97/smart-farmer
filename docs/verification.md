# Verification log (27 Dec 2026)

All checks ran against the live local build at `http://127.0.0.1:8000` (Chrome via Playwright, `frontend/dist` served by FastAPI).

## 1. Backend test suite

```
.venv\Scripts\python.exe -m pytest backend/tests -q   →  18 passed
```

Covers auth, farm profile, crop selection/calendar, tracking tasks, weather, threats, market (prices, history, forecast, arrivals, seasonal, alerts, compare, selling decision, profit calculator, expenses), assistant (scope refusals, sources), notifications and settings.

## 2. Route smoke (26 routes × 4 viewports)

Viewports: 1440×900, 1024×768, 820×1180, 390×844.

Result for every viewport: **26 routes, 0 console errors, 0 failed API responses, 0 horizontal overflow.**

Routes covered: `/`, `/about`, `/login`, `/register`, `/dashboard`, `/farm-profile`, `/crop-selection`, `/guide`, `/guide/1`, `/weather`, `/threats`, `/tracking`, `/tracking/1`, `/market`, `/market?tab=history`, `/market?tab=forecast`, `/market?tab=arrivals`, `/market?tab=alerts`, `/compare`, `/profit-calculator`, `/chat`, `/notifications`, `/profile`, `/cultivation-guide?crop=chickpea` (alias), `/profile#notifications`, and an unknown URL (404 page).

## 3. Functional click-through journey (23 steps)

Run on a freshly restored database; final state was restored again afterwards.

| Step | Result |
|---|---|
| A1 signed-out visit to `/tracking/1` redirects to `/login` | PASS |
| A2 wrong password shows the inline error, then demo login returns to `/tracking/1` | PASS (the deliberate 401 is the only captured error) |
| B1 dashboard shows crop, weather, market snapshot, 7 unread notifications, tasks | PASS |
| B2 "Open crop tracking" opens the tracking pages | PASS |
| B3 farm profile: validation, save, persists after reload, restored | PASS |
| B4 crop selection: 6 recommendations, compare 2 crops | PASS |
| B5 guide: 19 sections, switching updates URL, calendar renders | PASS |
| B6 weather: forecast + advisories load, refresh works | PASS |
| B7 threats: active risks, library search ("4 of 45 threats" for "borer"), photo tab | PASS |
| B8 tracking: complete a task → Done tab → reopen → back in Pending | PASS |
| B9 market: current prices, history chart, forecast 7-day horizon, arrivals + seasonality | PASS |
| B10 alerts: create ₹7,500 target alert, delete it, original alert intact | PASS |
| B11 compare: net realisation table, Selling decision tab, weighted score + "Why this recommendation" | PASS |
| B12 profit calculator: estimate renders; expense added and deleted; total back to ₹6,500 | PASS |
| B13 assistant: grounded answer with sources; pesticide product/dose query refused; off-topic redirect | PASS |
| B14 assistant history: reload, reopen session, delete it | PASS |
| B15 notifications: 7 unread, read/unread toggle, prefs toggle on → persists → restored off | PASS |
| B16 profile: validation, save/persist/restore, password rules, embedded prefs (in-app locked), logout guards | PASS |
| B17 register page: email, phone and password validation messages | PASS |
| C1 register a brand-new farmer via the UI | PASS |
| C2 new farmer creates farm from the dashboard empty state | PASS |
| C3 new farmer gets recommendations and adds the top crop to the calendar | PASS |
| C4 new crop has a guide and 13 generated calendar tasks | PASS |

Total functional steps: 22 PASS; the 1 WARN is step A2, where the wrong-password 401 is intentionally produced and shown in the browser console.

## 4. Demo state at hand-off

Restored from the pre-test backup and re-checked through the API:

- 1 user (`demo@smartfarmer.in`), farm "Demo Farm", village Hadinaru, Mysuru, Karnataka
- 1 active crop (chickpea, 2.0 acres), 10 pending tasks (2 overdue)
- 7 notifications, 7 unread; alert preferences default (`market_updates: false`, in-app only)
- 1 price alert (Bengal Gram, Mysuru, target above ₹5,980)
- 0 chat sessions
