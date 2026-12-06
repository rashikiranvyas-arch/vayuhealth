import asyncio
import logging
import math
from datetime import datetime, timedelta, timezone
import os
import time
from typing import Any, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
WAQI_BOUNDS_URL = "https://api.waqi.info/map/bounds/"
WAQI_FEED_URL = "https://api.waqi.info/feed/@{uid}/"
WAQI_MAX_KM = 40
CACHE_TTL = 600
TIMEOUT = httpx.Timeout(12.0, connect=6.0)

_cache: dict[str, tuple[float, Any]] = {}

PM25_BP = [(0, 50, 0.0, 12.0), (51, 100, 12.1, 35.4), (101, 150, 35.5, 55.4), (151, 200, 55.5, 150.4),
           (201, 300, 150.5, 250.4), (301, 400, 250.5, 350.4), (401, 500, 350.5, 500.4)]
PM10_BP = [(0, 50, 0, 54), (51, 100, 55, 154), (101, 150, 155, 254), (151, 200, 255, 354),
           (201, 300, 355, 424), (301, 400, 425, 504), (401, 500, 505, 604)]


def index_to_conc(index: float, bps) -> float:
    for i_lo, i_hi, c_lo, c_hi in bps:
        if index <= i_hi:
            return round(c_lo + (index - i_lo) / (i_hi - i_lo) * (c_hi - c_lo), 1)
    return bps[-1][3]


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


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p = math.pi / 180
    x = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lng2 - lng1) * p / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(x))


def _num(v) -> Optional[float]:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def parse_waqi_feed(data: dict) -> Optional[dict]:
    if data.get("status") != "ok" or not isinstance(data.get("data"), dict):
        return None
    d = data["data"]
    iaqi = {k: v.get("v") for k, v in (d.get("iaqi") or {}).items() if isinstance(v, dict)}
    pm25 = index_to_conc(iaqi["pm25"], PM25_BP) if _num(iaqi.get("pm25")) is not None else None
    pm10 = index_to_conc(iaqi["pm10"], PM10_BP) if _num(iaqi.get("pm10")) is not None else None
    if pm25 is None and pm10 is None:
        return None
    return {
        "status": "ok", "aqi_us": _num(d.get("aqi")), "station": (d.get("city") or {}).get("name"),
        "observed_at": (d.get("time") or {}).get("iso"), "pm25": pm25, "pm10": pm10,
    }


async def fetch_waqi(client: httpx.AsyncClient, lat: float, lng: float) -> dict:
    token = os.environ.get("WAQI_API_TOKEN", "").strip()
    if not token:
        return {"status": "not_configured"}
    try:
        bounds = await _get_json(client, WAQI_BOUNDS_URL, {"token": token, "latlng": f"{lat - 0.5},{lng - 0.5},{lat + 0.5},{lng + 0.5}"})
        stations = bounds.get("data") if bounds.get("status") == "ok" and isinstance(bounds.get("data"), list) else []
        near = sorted(
            ((haversine_km(lat, lng, s["lat"], s["lon"]), s) for s in stations if _num(s.get("aqi")) is not None and "lat" in s and "lon" in s),
            key=lambda x: x[0],
        )[:3]
        for dist, st in near:
            if dist > WAQI_MAX_KM:
                break
            parsed = parse_waqi_feed(await _get_json(client, WAQI_FEED_URL.format(uid=st["uid"]), {"token": token}))
            if parsed:
                parsed["distance_km"] = round(dist, 1)
                return parsed
        return {"status": "no_station"}
    except Exception as exc:
        logger.warning("WAQI fetch failed: %s", exc)
        return {"status": "error"}


async def fetch_open_meteo(client: httpx.AsyncClient, lat: float, lng: float):
    base = {"latitude": lat, "longitude": lng, "past_hours": 24, "forecast_hours": 73, "timeformat": "unixtime"}
    weather_p = {**base, "hourly": "temperature_2m,relative_humidity_2m,precipitation_probability,wind_speed_10m,surface_pressure,visibility,uv_index"}
    air_p = {**base, "hourly": "pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone"}
    results = await asyncio.gather(_get_json(client, WEATHER_URL, weather_p), _get_json(client, AIR_URL, air_p), return_exceptions=True)
    weather = None if isinstance(results[0], Exception) else results[0].get("hourly")
    air = None if isinstance(results[1], Exception) else results[1].get("hourly")
    for r in results:
        if isinstance(r, Exception):
            logger.warning("Open-Meteo fetch failed: %s", r)
    return weather, air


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


class Point(BaseModel):
    id: str = Field(..., pattern=r"^[a-z0-9-]{1,40}$")
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)


class OverviewIn(BaseModel):
    points: list[Point] = Field(..., min_length=1, max_length=40)


def build_router(require_user) -> APIRouter:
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
            waqi, (weather, air) = await asyncio.gather(fetch_waqi(client, lat, lng), fetch_open_meteo(client, lat, lng))
        hours = merge_hours(weather, air)
        result = {
            "fetched_at": int(time.time() * 1000),
            "hours": hours,
            "waqi": waqi,
            "status": {"waqi": waqi["status"], "weather": "ok" if weather else "error", "air_quality": "ok" if air else "error"},
        }
        if weather or air or waqi["status"] == "ok":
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
                logger.warning("Open-Meteo history failed: %s", exc)
                data = []
        return {"provider": "open-meteo", "status": "ok" if data else "error", "days": data[-days:]}

    @router.post("/overview")
    async def overview(body: OverviewIn, _: dict = Depends(require_user)):
        key = "ov:" + ";".join(f"{p.id}:{round(p.lat, 2)}:{round(p.lng, 2)}" for p in body.points)
        cached = cache_get(key)
        if cached:
            return cached
        params = {"latitude": ",".join(str(p.lat) for p in body.points), "longitude": ",".join(str(p.lng) for p in body.points),
                  "current": "pm2_5,pm10", "timeformat": "unixtime"}
        out: dict = {"fetched_at": int(time.time() * 1000), "provider": "open-meteo", "status": "error", "points": {}}
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                data = await _get_json(client, AIR_URL, params)
            rows = data if isinstance(data, list) else [data]
            for p, row in zip(body.points, rows):
                cur = row.get("current") or {}
                if cur.get("pm2_5") is not None and cur.get("pm10") is not None:
                    out["points"][p.id] = {"pm25": cur["pm2_5"], "pm10": cur["pm10"]}
            out["status"] = "ok" if out["points"] else "error"
        except Exception as exc:
            logger.warning("Open-Meteo overview failed: %s", exc)
        if out["status"] == "ok":
            cache_put(key, out)
        return out

    return router
