import asyncio
import logging
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx

import cpcb

logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)

URL = "https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69"
TTL = 30 * 60
ERR_TTL = 5 * 60
PAGE = 500
MAX_PAGES = 12
STALE_MIN = 180
IST = timezone(timedelta(hours=5, minutes=30))
POLL = {"PM2.5": "pm25", "PM10": "pm10", "NO2": "no2", "SO2": "so2", "CO": "co", "OZONE": "o3", "NH3": "nh3"}

_cache: dict[str, Any] = {"at": 0.0, "stations": None, "err_at": 0.0}
_lock = asyncio.Lock()


def configured() -> bool:
    return bool(os.environ.get("DATA_GOV_IN_API_KEY", "").strip())


def _num(v) -> Optional[float]:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f and f >= 0 else None


def parse_time(s: Optional[str]) -> Optional[float]:
    try:
        return datetime.strptime(s, "%d-%m-%Y %H:%M:%S").replace(tzinfo=IST).timestamp()
    except (TypeError, ValueError):
        return None


def group_records(records: list[dict]) -> list[dict]:
    out: dict[tuple, dict] = {}
    for r in records:
        lat, lng, name = _num(r.get("latitude")), _num(r.get("longitude")), (r.get("station") or "").strip()
        if lat is None or lng is None or not name or not (6 <= lat <= 38 and 68 <= lng <= 98):
            continue
        st = out.setdefault((name, round(lat, 4), round(lng, 4)), {"name": name, "lat": lat, "lng": lng, "city": r.get("city"), "state": r.get("state"), "obs": None, "pollutants": {}})
        t = parse_time(r.get("last_update"))
        if t and (st["obs"] is None or t > st["obs"]):
            st["obs"] = t
        key = POLL.get(r.get("pollutant_id"))
        if key and _num(r.get("pollutant_avg")) is not None:
            st["pollutants"][key] = {"avg": _num(r.get("pollutant_avg")), "min": _num(r.get("pollutant_min")), "max": _num(r.get("pollutant_max"))}
    return list(out.values())


def build_reading(st: dict, now: float) -> dict:
    slug = re.sub(r"[^a-z0-9]+", "-", st["name"].lower()).strip("-")
    avgs = {p: (st["pollutants"].get(p) or {}).get("avg") for p in cpcb.POLLUTANTS}
    r: dict[str, Any] = {"uid": f"cpcb:{slug}", "name": f"{st['name']}, {st.get('city') or ''}".strip(", "), "lat": st["lat"], "lng": st["lng"], "kind": "observed", "official": True,
                         "standard": "CPCB NAQI (computed by VayuHealth from CPCB-published averages)", "source_via": "data.gov.in (CPCB official feed)", "warnings": [], "status": "ok",
                         "provider": "Central Pollution Control Board (CPCB)", "provider_url": "https://data.gov.in/catalog/real-time-air-quality-index", "observed_at": None, "age_minutes": None,
                         "latest": None, "averages": {k: v for k, v in avgs.items()}, "hours_collected": None, "aqi": None, "aqi_category": None, "dominant": None,
                         "aqi_provisional": None, "aqi_provisional_category": None}
    if st["obs"]:
        r["observed_at"] = datetime.fromtimestamp(st["obs"], timezone.utc).isoformat()
        r["age_minutes"] = round((now - st["obs"]) / 60)
    if r["age_minutes"] is None:
        r["status"] = "no_data"; r["warnings"].append("Station reports no timestamp")
        return r
    if r["age_minutes"] < -5:
        r["status"] = "invalid"; r["warnings"].append("Observation timestamp is in the future: reading rejected")
        return r
    if r["age_minutes"] > STALE_MIN:
        r["status"] = "stale"; r["warnings"].append(f"Last update {r['age_minutes'] // 60} h ago: data unavailable")
        return r
    vals = [v for v in avgs.values() if v is not None]
    pm25, pm10 = avgs.get("pm25"), avgs.get("pm10")
    if not vals:
        r["status"] = "no_data"; r["warnings"].append("No pollutant values")
    elif any(v > 1500 for v in vals):
        r["status"] = "invalid"; r["warnings"].append("Out-of-range pollutant value")
    elif pm25 is not None and pm10 is not None and pm10 < pm25 * 0.8:
        r["status"] = "invalid"; r["warnings"].append("PM10 is lower than PM2.5 (physically inconsistent)")
    if r["status"] != "ok":
        return r
    res = cpcb.compute_aqi(avgs)
    r["aqi"], r["aqi_category"], r["dominant"] = res["aqi"], res["category"], res["dominant"]
    if res["aqi"] is None:
        r["warnings"].append("AQI not computable: fewer than 3 pollutants including PM2.5 or PM10 were published")
    r["warnings"].append("Pollutant values are CPCB's published averages; the averaging window is as published by CPCB and was not independently verified.")
    return r


async def load_stations() -> Optional[list[dict]]:
    if not configured():
        return None
    now = time.time()
    if _cache["stations"] is not None and now - _cache["at"] < TTL:
        return _cache["stations"]
    if now - _cache["err_at"] < ERR_TTL:
        return _cache["stations"]
    async with _lock:
        if _cache["stations"] is not None and time.time() - _cache["at"] < TTL:
            return _cache["stations"]
        records: list[dict] = []
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=8.0)) as c:
                for page in range(MAX_PAGES):
                    r = await c.get(URL, params={"api-key": os.environ["DATA_GOV_IN_API_KEY"].strip(), "format": "json", "offset": page * PAGE, "limit": PAGE})
                    r.raise_for_status()
                    data = r.json()
                    recs = data.get("records") or []
                    records += recs
                    if not recs or len(records) >= int(data.get("total") or 0):
                        break
            _cache.update(at=time.time(), stations=group_records(records), err_at=0.0)
        except Exception as exc:
            logger.warning("official feed failed: %s", type(exc).__name__)
            _cache["err_at"] = time.time()
    return _cache["stations"]


async def official_in_bbox(bbox: tuple) -> dict:
    s, w, n, e = bbox
    if not configured():
        return {"status": "not_configured", "stations": []}
    stations = await load_stations()
    if stations is None:
        return {"status": "error", "stations": []}
    now = time.time()
    return {"status": "ok", "stations": [build_reading(st, now) for st in stations if s <= st["lat"] <= n and w <= st["lng"] <= e]}


def merge_with_waqi(official: list[dict], waqi: list[dict], haversine) -> list[dict]:
    keep = [w for w in waqi if not any(haversine(w["lat"], w["lng"], o["lat"], o["lng"]) < 0.5 for o in official)]
    return official + keep
