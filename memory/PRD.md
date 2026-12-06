# VayuHealth – Environmental Health Intelligence Platform

## Original problem statement
Responsive India-first environmental health web app (white / forest-green / mint theme): Landing, Login/Register, Dashboard (AQI, PM2.5, PM10, weather, risk, precautions, trends, 72h forecast preview), Air Quality, 72h Forecast, Health Insights, AQI Map, AI Assistant, Alerts, Profile, Settings. Stage 2: real auth + database. Stage 3: real environmental data (WAQI + Open-Meteo weather/forecast + Open-Meteo air-quality forecast; fall back to clearly labelled demo data on failure).

## Architecture
- Frontend: React, Tailwind, shadcn, recharts, react-leaflet. `AuthContext` (cookie session), `AppContext` (profile/preferences, live data merge over deterministic demo data, `dataStatus`).
- Backend (FastAPI + MongoDB): `server.py` (auth, profile, preferences, assistant), `auth_utils.py` (bcrypt, JWT cookie, validation, login lockout), `environment.py` (Open-Meteo + WAQI, 10-min cache).
- Collections: `users` (unique id/email, bcrypt hash, role), `user_profiles`, `user_preferences`, `chat_messages`.
- Auth: email+password, bcrypt, JWT in httpOnly Secure SameSite=Lax cookie `vayu_session` (7 days). Clerk removed.
- Endpoints: `/api/auth/{register,login,logout,me}`, `/api/me/{profile,preferences}`, `/api/assistant/{chat,history}`, `/api/environment/{location,overview}`.

## Data sources
- Open-Meteo weather + air-quality (CAMS model estimate, past 24h + next 72h). Labelled "model data", never as station/official.
- WAQI station feed: active (WAQI_API_TOKEN set). Nearest station via /map/bounds (<=40 km, needs numeric AQI), then /feed/@uid; PM index converted to µg/m³. Falls back to Open-Meteo model when no station.
- 7d/30d history: real daily averages from Open-Meteo (`/api/environment/history`). Only the landing sample card remains demo data (labelled).

## Done
- Stage 8 (Dec 2026): Best Commute Time + route map on /dashboard/commute (`route.py` OSRM road route + straight-line fallback, `RouteSection.jsx`: satellite Leaflet map with start/destination AQI labels, risk circles, legend, cleanest-hour card from modelled hourly AQI averaged over waypoints). Tests: backend 117 pass; testing agent iteration_9.
- Stage 7 (Dec 2026): Commute Compare (`/dashboard/commute`, `places.py`, collection `saved_places`, `/api/geo/search`, removed on account deletion); official CPCB feed (`official.py`, data.gov.in resource 3b01bcb8..., needs `DATA_GOV_IN_API_KEY`; NOT verified live because data.gov.in is unreachable from preview; parser/AQI covered by unit tests; falls back to WAQI with a labelled status); locality boundaries use validated OpenStreetMap polygons for 9 localities (`data/boundaries.json`, built by `scripts/fetch_boundaries.py`), boxes elsewhere. Also: city-name matching for nearby alerts, ErrorBoundary, sample-alert labels. Tests: backend 106 pass; testing agent iteration_8.
- Stage 6 (Dec 2026) Automatic location: `lib/useGeolocation.js` (watchPosition, 1 km threshold, paused when tab hidden, opt-out clears watch and stored location), `geo.py` `/api/geo/reverse` (Nominatim, cached, auth), `LocationBanner` (granted / locating / denied / unavailable / previously detected / manual), CitySelect "My location"/"Use my current location", map centres on user with blue marker + "Centre on me". Last location kept only in this browser (`vh_last_loc`, rounded). Denied -> manual city, never a random city. Tests: backend 91 pass; testing agent iteration_5 all scenarios pass.
- Stage 5 (Dec 2026) AQI Map locality accuracy: `cpcb.py` (CPCB NAQI sub-indices; 24h avg for PM2.5/PM10/NO2/SO2/NH3, 8h for CO/O3; needs >=3 pollutants incl. PM, >=16/24 and >=6/8 hourly values), `stations.py` (WAQI-relayed station observations, hourly accumulation in `station_observations` schema 2 via 45-min poller, quality flags: stale >180 min, future timestamp, duplicate, invalid, conflict, not_loaded). Endpoints `/api/stations/viewport`, `/api/environment/model-grid` (Open-Meteo CAMS 0.4deg cells). Dashboard/map/ranking use one `summary` (station official AQI else modelled CPCB-method AQI, labelled not official). Map: localities (`data/localities.js`, approximate boundaries), layer toggles, clustering, station detail, nearest stations, debounced viewport fetch + caching. Tests: backend 89 pass; testing agent iteration_4 (fixed WAQI local-epoch timestamp bug, getDaily crash, mobile overflow, demo AQI fallback).
- Stage 4 (Dec 2026): WAQI live, real history, in-app live alerts (toast + bell, on login/location change/15-min refresh, per-user dedupe), delete account (password-confirmed hard delete).
- Stage 1 (Dec 2026): all pages. Stage 2: custom auth + DB. Stage 3: live data integration.
- Tests: backend pytest 39/39; frontend flows verified by testing agent (iteration_2).

## Backlog
- P0: add WAQI token to enable station readings
- P1: real historical 7d/30d data; real alert delivery (email/SMS/WhatsApp); account deletion; per-IP login throttling
- P2: US EPA AQI display, PWA/push, more countries

## Personal Air Protection — REMOVED at user request (page, nav item and data files deleted)

## Evidence-based recommendations in Health Insights (2026-12)
- Rendered only inside the existing Health Insights "Precautions" card via `components/vayu/EvidenceAdvice.jsx`; rules in `data/advisory.js`, sources in `data/evidence.js`; `summary` exposed from AppContext (no new API calls).
- Sources: MoHFW/NCDC advisory (1 Nov 2025), CDC/NIOSH, US EPA, WHO (24 Oct 2024). Adapts to CPCB band, dominant pollutant, measured/modelled/stale/unavailable; optional private profile personalisation (per-user toggle).
- Air Protection page and Alerts page removed (notification bell kept). Tests: 12 Jest unit tests + testing agent iteration_11 (100%).
- Health Insights advice cards made interactive: icon + colour accent per action, "What to do" always visible, "Why & evidence" expands per card, "Expand all / Collapse all" control. No content removed.

## B2B modules (Dec 2026)
- Nearby Care (/dashboard/care): verified listings (admin-approved + active plan) + OpenStreetMap public listings (not verified); priority verified > distance band > clinic plan > respiratory relevance; directions (Google Maps link), call; guidance never implies hospitalisation. High-AQI (>=301) alert in bell + Overview callout.
- For Business (/dashboard/business): onboarding (healthcare / corporate), healthcare dashboard (locality distribution: stations observed + CAMS model cells, high-pollution list, daily/hourly/diurnal trends, relative demand indicator — not patient counts, visibility stats, k-anon area searches), corporate dashboard (≤5 workplaces/2000 workers, AQI, risk forecast 24h + days, shift exposure, recommendations w/ sources, CSV reports, bell alerts).
- Billing: plans doctor ₹299→₹499, clinic ₹1,999→₹2,999, corporate ₹4,999→₹9,999 (launch price first 3 monthly periods), annual = 10× standard; prepaid stacking periods; Razorpay + Cashfree code ready but KEYS NOT CONFIGURED (RAZORPAY_KEY_ID/SECRET/WEBHOOK_SECRET, CASHFREE_CLIENT_ID/SECRET, CASHFREE_ENV); admin can grant/cancel periods.
- Admin (/dashboard/admin): ADMIN_EMAILS env (owner + qa.admin test entry; remove qa entry before go-live).
- Files: backend/analytics.py, billing.py, business.py, care.py; frontend pages Business/NearbyCare/Admin, components/business/*.
- Env notes: WAQI_API_TOKEN and DATA_GOV_IN_API_KEY missing in this environment -> station data not_configured.
