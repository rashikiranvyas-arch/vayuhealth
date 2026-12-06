import asyncio
import logging
import math
from datetime import datetime, timedelta, timezone
import os
import time
from typing import Any, Optional

import httpx
import cpcb
import stations
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
GRID_DEG = 0.4
MAX_GRID_CELLS = 100
CACHE_TTL = 600
TIMEOUT = httpx.Timeout(12.0, connect=6.0)

_cache: dict[str, tuple[float, Any]] = {}

def cache_get(key: str):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_TTL:
        return hit[1]
    return None


def cache_put(key: str, value: Any):
    if len(_cache) > 500:
        _cache.clear()
    _cache[key] = (time.time(), value)


async def _get_json(client: httpx.AsyncClient, url: str, params: Optional[dict] = None):
    r = await client.get(url, params=params)
    r.raise_for_status()
    return r.json()


async def fetch_open_meteo(client: httpx.AsyncClient, lat: float, lng: float):
    base = {"latitude": lat, "longitude": lng, "past_hours": 48, "forecast_hours": 73, "timeformat": "unixtime"}
    weather_p = {**base, "hourly": "temperature_2m,relative_humidity_2m,precipitation_probability,wind_speed_10m,surface_pressure,visibility,uv_index"}
    air_p = {**base, "hourly": "pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone"}
    results = await asyncio.gather(_get_json(client, WEATHER_URL, weather_p), _get_json(client, AIR_URL, air_p), return_exceptions=True)
    for r in results:
        if isinstance(r, Exception):
            logger.warning("Open-Meteo fetch failed: %r", r)
    weather = None if isinstance(results[0], Exception) else results[0].get("hourly")
    air_raw = None if isinstance(results[1], Exception) else results[1]
    return weather, (air_raw.get("hourly") if air_raw else None), air_raw


def _val(arr, i, default=None):
    try:
        v = arr[i]
    except (TypeError, IndexError):
        return default
    return default if v is None else v


def merge_hours(weather: Optional[dict], air: Optional[dict]) -> list[dict]:
    times = (weather or air or {}).get("time") or []
    hours = []
    for i, ts in enumerate(times):
        h: dict = {"ts": int(ts) * 1000}
        if air:
            pm25, pm10 = _val(air["pm2_5"], i), _val(air["pm10"], i)
            if pm25 is None or pm10 is None:
                pm25 = pm10 = None
            h.update(pm25=pm25, pm10=pm10,
                     no2=_val(air["nitrogen_dioxide"], i), so2=_val(air["sulphur_dioxide"], i),
                     o3=_val(air["ozone"], i),
                     co=round(_val(air["carbon_monoxide"], i, 0) / 1000, 2) if _val(air["carbon_monoxide"], i) is not None else None)
        if weather:
            vis = _val(weather["visibility"], i)
            h.update(temp=_val(weather["temperature_2m"], i), humidity=_val(weather["relative_humidity_2m"], i),
                     wind=_val(weather["wind_speed_10m"], i), rain=_val(weather["precipitation_probability"], i, 0),
                     pressure=_val(weather["surface_pressure"], i), uv=_val(weather["uv_index"], i),
                     visibility=round(vis / 1000, 1) if vis is not None else None)
        hours.append(h)
    if air:
        for h, res in zip(hours, cpcb.rolling_series(hours)):
            h.update(aqi=res["aqi"], aqi_category=res["category"], aqi_dominant=res["dominant"])
    return hours


def daily_averages(hourly: dict, utc_offset: int, days: int) -> list[dict]:
    today = (datetime.now(timezone.utc) + timedelta(seconds=utc_offset)).strftime("%Y-%m-%d")
    buckets: dict[str, dict[str, list]] = {}
    for i, t in enumerate(hourly.get("time", [])):
        day = t[:10]
        if day >= today:
            continue
        b = buckets.setdefault(day, {k: [] for k in ("pm25", "pm10", "no2", "so2", "o3", "co")})
        for key, src in (("pm25", "pm2_5"), ("pm10", "pm10"), ("no2", "nitrogen_dioxide"), ("so2", "sulphur_dioxide"), ("o3", "ozone"), ("co", "carbon_monoxide")):
            v = _val(hourly.get(src), i)
            if v is not None:
                b[key].append(v)
    out = []
    for day in sorted(buckets)[-days:]:
        b = buckets[day]
        if len(b["pm25"]) < 12 or len(b["pm10"]) < 12:
            continue
        avg = lambda xs: round(sum(xs) / len(xs), 1) if xs else None  # noqa: E731
        noon = datetime.fromisoformat(day + "T12:00:00") - timedelta(seconds=utc_offset)
        out.append({"date": day, "ts": int(noon.replace(tzinfo=timezone.utc).timestamp() * 1000),
                    "pm25": avg(b["pm25"]), "pm10": avg(b["pm10"]), "no2": avg(b["no2"]), "so2": avg(b["so2"]), "o3": avg(b["o3"]),
                    "co": round(avg(b["co"]) / 1000, 2) if b["co"] else None})
    return out


def current_index(hours: list[dict], now_ms: Optional[int] = None) -> int:
    now_ms = now_ms or int(time.time() * 1000)
    idx = 0
    for i, h in enumerate(hours):
        if h["ts"] <= now_ms:
            idx = i
    return idx


def make_summary(hours: list[dict], station: Optional[dict], air_raw: Optional[dict]) -> dict:
    """One validated AQI per location: official station AQI if available, else CPCB-method modelled AQI."""
    cur = hours[current_index(hours)] if hours else None
    if station and station.get("aqi") is not None:
        return {"aqi": station["aqi"], "category": station["aqi_category"], "source": "station", "kind": "observed", "provider": station["provider"],
                "station": station["name"], "via": station.get("source_via", "WAQI relay"), "timestamp": station["observed_at"], "standard": "CPCB NAQI (24h/8h averages)", "dominant": station["dominant"]}
    if cur and cur.get("aqi") is not None:
        return {"aqi": cur["aqi"], "category": cur["aqi_category"], "source": "model", "kind": "modelled", "provider": "Open-Meteo (CAMS atmospheric model)",
                "station": None, "timestamp": datetime.fromtimestamp(cur["ts"] / 1000, timezone.utc).isoformat(), "standard": "CPCB NAQI method on modelled 24h/8h averages (not official)",
                "dominant": cur.get("aqi_dominant"), "grid": {"lat": air_raw.get("latitude"), "lng": air_raw.get("longitude")} if air_raw else None}
    return {"aqi": None, "category": None, "source": None, "kind": None, "provider": None, "reason": "Data unavailable"}


class Point(BaseModel):
    id: str = Field(..., pattern=r"^[a-z0-9-]{1,40}$")
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)


class OverviewIn(BaseModel):
    points: list[Point] = Field(..., min_length=1, max_length=40)


def build_router(require_user, db) -> APIRouter:
    router = APIRouter(prefix="/api/environment")

    @router.get("/location")
    async def location_data(lat: float, lng: float, _: dict = Depends(require_user)):
        if not (-90 <= lat <= 90 and -180 <= lng <= 180):
            raise HTTPException(status_code=422, detail="Invalid coordinates")
        key = f"loc:{round(lat, 2)}:{round(lng, 2)}"
        cached = cache_get(key)
        if cached:
            return cached
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            (weather, air, air_raw), station = await asyncio.gather(fetch_open_meteo(client, lat, lng), stations.best_station_near(db, lat, lng))
        hours = merge_hours(weather, air)
        result = {
            "fetched_at": int(time.time() * 1000),
            "hours": hours,
            "station": station,
            "summary": make_summary(hours, station, air_raw),
            "model": {"provider": "Open-Meteo (CAMS atmospheric model)", "kind": "modelled", "resolution_deg": GRID_DEG,
                      "grid": {"lat": air_raw.get("latitude"), "lng": air_raw.get("longitude")} if air_raw else None} if air else None,
            "status": {"station": "ok" if station else ("not_configured" if not os.environ.get("WAQI_API_TOKEN") else "no_station"),
                       "weather": "ok" if weather else "error", "air_quality": "ok" if air else "error"},
        }
        if weather or air or station:
            cache_put(key, result)
        return result

    @router.get("/history")
    async def history(lat: float, lng: float, days: int = 30, _: dict = Depends(require_user)):
        if not (-90 <= lat <= 90 and -180 <= lng <= 180) or days not in (7, 30):
            raise HTTPException(status_code=422, detail="Invalid coordinates or days (use 7 or 30)")
        key = f"hist:{round(lat, 2)}:{round(lng, 2)}"
        data = cache_get(key)
        if data is None:
            params = {"latitude": lat, "longitude": lng, "past_days": 31, "forecast_days": 1, "timezone": "auto",
                      "hourly": "pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone"}
            try:
                async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                    raw = await _get_json(client, AIR_URL, params)
                data = daily_averages(raw.get("hourly") or {}, int(raw.get("utc_offset_seconds") or 0), 30)
                if data:
                    cache_put(key, data)
            except Exception as exc:
                logger.warning("Open-Meteo history failed: %r", exc)
                data = []
        return {"provider": "open-meteo", "status": "ok" if data else "error", "days": data[-days:]}

    @router.post("/overview")
    async def overview(body: OverviewIn, _: dict = Depends(require_user)):
        key = "ov2:" + ";".join(f"{p.id}:{round(p.lat, 2)}:{round(p.lng, 2)}" for p in body.points)
        cached = cache_get(key)
        if cached:
            return cached
        params = {"latitude": ",".join(str(p.lat) for p in body.points), "longitude": ",".join(str(p.lng) for p in body.points),
                  "hourly": "pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone", "past_hours": 48, "forecast_hours": 2, "timeformat": "unixtime"}
        out: dict = {"fetched_at": int(time.time() * 1000), "status": "error", "points": {}}
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                data = await _get_json(client, AIR_URL, params)
            rows = data if isinstance(data, list) else [data]
            for p, row in zip(body.points, rows):
                hours = merge_hours(None, row.get("hourly"))
                if not hours:
                    continue
                station = await stations.best_station_near(db, p.lat, p.lng, refresh=False)
                summary = make_summary(hours, station, row)
                cur = hours[current_index(hours)]
                if summary["aqi"] is not None:
                    out["points"][p.id] = {"aqi": summary["aqi"], "category": summary["category"], "source": summary["source"], "kind": summary["kind"],
                                           "provider": summary["provider"], "timestamp": summary["timestamp"], "standard": summary["standard"],
                                           "pm25": station["latest"]["pm25"] if station and station["latest"].get("pm25") is not None else cur["pm25"],
                                           "pm10": station["latest"]["pm10"] if station and station["latest"].get("pm10") is not None else cur["pm10"]}
            out["status"] = "ok" if out["points"] else "error"
        except Exception as exc:
            logger.warning("Open-Meteo overview failed: %r", exc)
        if out["status"] == "ok":
            cache_put(key, out)
        return out

    @router.get("/model-grid")
    async def model_grid(south: float, west: float, north: float, east: float, _: dict = Depends(require_user)):
        if not (-90 <= south < north <= 90 and -180 <= west < east <= 180):
            raise HTTPException(status_code=422, detail="Invalid viewport")
        ks = range(math.floor(south / GRID_DEG), math.ceil(north / GRID_DEG) + 1)
        ls = range(math.floor(west / GRID_DEG), math.ceil(east / GRID_DEG) + 1)
        pts = [(round(k * GRID_DEG, 2), round(l * GRID_DEG, 2)) for k in ks for l in ls]
        if len(pts) > MAX_GRID_CELLS:
            raise HTTPException(status_code=422, detail="Zoom in to view the model grid")
        key = "grid:" + ",".join(f"{a}:{b}" for a, b in pts)
        cached = cache_get(key)
        if cached:
            return cached
        params = {"latitude": ",".join(str(a) for a, _ in pts), "longitude": ",".join(str(b) for _, b in pts),
                  "hourly": "pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone", "past_hours": 24, "forecast_hours": 2, "timeformat": "unixtime"}
        result: dict = {"status": "error", "provider": "Open-Meteo (CAMS atmospheric model)", "kind": "modelled", "resolution_deg": GRID_DEG,
                        "standard": "CPCB NAQI method on modelled 24h/8h averages (not official)", "cells": []}
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                data = await _get_json(client, AIR_URL, params)
            for (a, b), row in zip(pts, data if isinstance(data, list) else [data]):
                hours = merge_hours(None, row.get("hourly"))
                if not hours:
                    continue
                cur = hours[current_index(hours)]
                if cur.get("aqi") is None:
                    continue
                result["cells"].append({"lat": a, "lng": b, "grid_lat": row.get("latitude"), "grid_lng": row.get("longitude"), "aqi": cur["aqi"],
                                        "category": cur["aqi_category"], "dominant": cur["aqi_dominant"], "pm25": cur["pm25"], "pm10": cur["pm10"],
                                        "valid_time": datetime.fromtimestamp(cur["ts"] / 1000, timezone.utc).isoformat()})
            result["status"] = "ok" if result["cells"] else "error"
        except Exception as exc:
            logger.warning("model grid failed: %r", exc)
        if result["status"] == "ok":
            cache_put(key, result)
        return result

    return router
