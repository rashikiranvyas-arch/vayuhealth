# VayuHealth – Environmental Health Intelligence Platform

## Original problem statement
Build a modern, responsive web app "VayuHealth" (white / forest-green / mint-green SaaS dashboard): Landing, Login/Register, Dashboard (AQI, PM2.5, PM10, weather, risk, precautions, trends, 72h forecast preview), Air Quality, 72h Forecast, Health Insights, Interactive AQI Map, AI Health Assistant, Alerts, Profile, Settings. India-first multi-city, ready for international expansion, realistic but clearly labelled DEMONSTRATION data, working navigation, mobile friendly, no complex ML or external data APIs.

## User choices
- Auth: Email+password AND Google (Emergent-managed Clerk)
- AI assistant: real AI answers (Claude via Emergent LLM key)

## Architecture
- Frontend: React + Tailwind + shadcn, recharts, react-leaflet. Demo data generated client-side (`src/data/aqi.js`, `cities.js`, `precautions.js`), deterministic per city/hour.
- Backend: FastAPI + MongoDB. `clerk_auth.py` (Clerk), `server.py`: `/api/profile` (GET/PUT), `/api/assistant/chat` (SSE streaming, claude-sonnet-5-5), `/api/assistant/history` (GET/DELETE).
- Routes: `/`, `/sign-in`, `/sign-up`, `/dashboard/{,air-quality,forecast,health-insights,map,ai-assistant,alerts,profile,settings}`.

## Implemented (Dec 2026)
- All pages above, 19 locations (16 India incl. Delhi NCR localities, Singapore, London), NAQI AQI calc, personalised risk/precautions, demo labelling everywhere.
- Profile/alert/settings persisted per user; AI chat with persisted history.
- Testing: backend 12/12, frontend flows pass (iteration_1). Fixed: infinite profile fetch loop; map tiles switched to OpenStreetMap.

## Backlog
- P1: Connect real AQI/weather data source (CPCB / OpenAQ / Open-Meteo) replacing demo generator
- P1: Real alert delivery (email/SMS/WhatsApp) — currently simulated
- P2: US EPA AQI standard, more countries, PWA/push, CSV export, health diary
