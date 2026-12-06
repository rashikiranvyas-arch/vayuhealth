import asyncio
import logging
import math
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException

import cpcb
import official

logger = logging.getLogger(__name__)

WAQI_BOUNDS_URL = "https://api.waqi.info/map/bounds/"
WAQI_FEED_URL = "https://api.waqi.info/feed/@{uid}/"
TIMEOUT = httpx.Timeout(12.0, connect=6.0)
CACHE_TTL = 15 * 60
STALE_MIN = 180
MAX_FEEDS = 30
MAX_SPAN_DEG = 6.0
NEAREST_KM = 25

POLL_POINTS = [("delhi", 28.6139, 77.209), ("mumbai", 19.076, 72.8777), ("pune", 18.5204, 73.8567), ("bengaluru", 12.9716, 77.5946),
               ("chennai", 13.0827, 80.2707), ("hyderabad", 17.385, 78.4867), ("kolkata", 22.5726, 88.3639), ("ahmedabad", 23.0225, 72.5714),
               ("jaipur", 26.9124, 75.7873), ("lucknow", 26.8467, 80.9462), ("patna", 25.5941, 85.1376), ("chandigarh", 30.7333, 76.7794),
               ("shillong", 25.5788, 91.8933), ("noida", 28.5355, 77.391), ("gurugram", 28.4595, 77.0266), ("singapore", 1.3521, 103.8198),
               ("london", 51.5072, -0.1276)]

# WAQI exposes US-EPA sub-indices; invert to concentrations (gas conversions at 25C). Derived values, flagged as such.
EPA_INV = {
    "pm25": ([(0, 50, 0.0, 12.0), (51, 100, 12.1, 35.4), (101, 150, 35.5, 55.4), (151, 200, 55.5, 150.4), (201, 300, 150.5, 250.4), (301, 400, 250.5, 350.4), (401, 500, 350.5, 500.4)], 1.0),
    "pm10": ([(0, 50, 0, 54), (51, 100, 55, 154), (101, 150, 155, 254), (151, 200, 255, 354), (201, 300, 355, 424), (301, 400, 425, 504), (401, 500, 505, 604)], 1.0),
    "no2": ([(0, 50, 0, 53), (51, 100, 54, 100), (101, 150, 101, 360), (151, 200, 361, 649), (201, 300, 650, 1249), (301, 400, 1250, 1649), (401, 500, 1650, 2049)], 1.88),
    "so2": ([(0, 50, 0, 35), (51, 100, 36, 75), (101, 150, 76, 185), (151, 200, 186, 304), (201, 300, 305, 604), (301, 400, 605, 804), (401, 500, 805, 1004)], 2.62),
    "o3": ([(0, 50, 0, 54), (51, 100, 55, 70), (101, 150, 71, 85), (151, 200, 86, 105), (201, 300, 106, 200)], 1.96),
    "co": ([(0, 50, 0, 4.4), (51, 100, 4.5, 9.4), (101, 150, 9.5, 12.4), (151, 200, 12.5, 15.4), (201, 300, 15.5, 30.4), (301, 400, 30.5, 40.4), (401, 500, 40.5, 50.4)], 1.145),
}

_bounds_cache: dict[str, tuple[float, list]] = {}
_feed_cache: dict[int, tuple[float, Optional[dict]]] = {}


def haversine_km(lat1, lng1, lat2, lng2) -> float:
    p = math.pi / 180
    x = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lng2 - lng1) * p / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(x))


def _num(v) -> Optional[float]:
    try:
        f = float(v)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def invert_index(pollutant: str, idx: Optional[float]) -> Optional[float]:
    idx = _num(idx)
    if idx is None or idx < 0 or idx > 500:
        return None
    table, factor = EPA_INV[pollutant]
    for i_lo, i_hi, c_lo, c_hi in table:
        if idx <= i_hi:
            conc = c_lo + (idx - i_lo) / (i_hi - i_lo) * (c_hi - c_lo)
            return round(conc * factor, 2 if pollutant == "co" else 1)
    return None


def parse_feed(payload: dict) -> Optional[dict]:
    d = payload.get("data") if payload.get("status") == "ok" else None
    if not isinstance(d, dict):
        return None
    iaqi = {k: v.get("v") for k, v in (d.get("iaqi") or {}).items() if isinstance(v, dict)}
    vals = {p: invert_index(p, iaqi.get(p)) for p in cpcb.POLLUTANTS}
    try:
        obs = datetime.fromisoformat((d.get("time") or {}).get("iso")).timestamp()
    except (TypeError, ValueError):
        obs = None
    attrs = [a for a in (d.get("attributions") or []) if isinstance(a, dict) and "waqi" not in (a.get("name") or "").lower()]
    return {"vals": vals, "observed_at": int(obs) if obs else None,
            "provider": (attrs[0].get("name") if attrs else None) or "Unknown provider",
            "provider_url": attrs[0].get("url") if attrs else None}


async def _get(client: httpx.AsyncClient, url: str, params: dict) -> dict:
    r = await client.get(url, params=params)
    r.raise_for_status()
    return r.json()


async def fetch_bounds(client, token: str, south, west, north, east) -> list[dict]:
    key = f"{south:.1f},{west:.1f},{north:.1f},{east:.1f}"
    hit = _bounds_cache.get(key)
    if hit and time.time() - hit[0] < CACHE_TTL:
        return hit[1]
    data = await _get(client, WAQI_BOUNDS_URL, {"token": token, "latlng": f"{south},{west},{north},{east}"})
    rows = data.get("data") if data.get("status") == "ok" and isinstance(data.get("data"), list) else []
    out = []
    for s in rows:
        lat, lng = _num(s.get("lat")), _num(s.get("lon"))
        if lat is None or lng is None or s.get("uid") is None:
            continue
        t = (s.get("station") or {}).get("time")
        try:
            ts = int(datetime.fromisoformat(t).timestamp()) if t else None
        except ValueError:
            ts = None
        out.append({"uid": int(s["uid"]), "lat": lat, "lng": lng, "name": (s.get("station") or {}).get("name") or f"Station {s['uid']}", "last_seen": ts})
    _bounds_cache[key] = (time.time(), out)
    if len(_bounds_cache) > 300:
        _bounds_cache.clear()
    return out


async def refresh_bbox(db, south, west, north, east) -> list[dict]:
    """Fetch WAQI station list for a bbox, pull fresh feeds, persist hourly observations. Returns station list."""
    token = os.environ.get("WAQI_API_TOKEN", "").strip()
    if not token:
        return []
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        stations = await fetch_bounds(client, token, south, west, north, east)
        now = time.time()
        cx, cy = (south + north) / 2, (west + east) / 2
        fresh = sorted((s for s in stations if s["last_seen"] and now - s["last_seen"] <= STALE_MIN * 60), key=lambda s: haversine_km(cx, cy, s["lat"], s["lng"]))[:MAX_FEEDS]
        sem = asyncio.Semaphore(8)

        async def one(s):
            hit = _feed_cache.get(s["uid"])
            if hit and now - hit[0] < CACHE_TTL:
                return s, hit[1]
            async with sem:
                try:
                    feed = parse_feed(await _get(client, WAQI_FEED_URL.format(uid=s["uid"]), {"token": token}))
                except Exception as exc:
                    logger.warning("WAQI feed %s failed: %r", s["uid"], exc)
                    return s, None
            _feed_cache[s["uid"]] = (now, feed)
            return s, feed

        results = await asyncio.gather(*(one(s) for s in fresh))
    for s, feed in results:
        if not feed or not feed["observed_at"] or all(v is None for v in feed["vals"].values()):
            continue
        hour = feed["observed_at"] // 3600
        await db.station_observations.update_one(
            {"uid": s["uid"], "hour": hour},
            {"$set": {"schema": 2, "observed_at": feed["observed_at"], "name": s["name"], "lat": s["lat"], "lng": s["lng"], "provider": feed["provider"],
                      "provider_url": feed["provider_url"], "vals": feed["vals"]}, "$setOnInsert": {"created_at": datetime.now(timezone.utc)}},
            upsert=True)
    return stations


def _iso(ts: int) -> str:
    return datetime.fromtimestamp(ts, timezone.utc).isoformat()


def build_reading(station: dict, docs: list[dict], now: float) -> dict:
    """docs: stored hourly observations for this station (any order, last 24h+)."""
    r: dict[str, Any] = {"uid": station["uid"], "name": station["name"], "lat": station["lat"], "lng": station["lng"], "kind": "observed",
                         "standard": "CPCB NAQI (computed by VayuHealth)", "source_via": "WAQI relay", "warnings": [], "status": "ok",
                         "provider": None, "provider_url": None, "observed_at": None, "age_minutes": None, "latest": None, "averages": None,
                         "hours_collected": 0, "aqi": None, "aqi_category": None, "dominant": None, "aqi_provisional": None, "aqi_provisional_category": None}
    last_seen = station.get("last_seen")
    docs = sorted(docs, key=lambda d: d["hour"])
    latest_doc = docs[-1] if docs else None
    obs = latest_doc["observed_at"] if latest_doc else last_seen
    if obs:
        r["observed_at"] = _iso(obs)
        r["age_minutes"] = round((now - obs) / 60)
    if latest_doc:
        r["provider"], r["provider_url"] = latest_doc.get("provider"), latest_doc.get("provider_url")
    if r["age_minutes"] is not None and r["age_minutes"] < -5:
        r["status"], r["aqi"] = "invalid", None
        r["warnings"].append("Observation timestamp is in the future: reading rejected")
        return r
    if not latest_doc and last_seen and now - last_seen <= STALE_MIN * 60:
        r["status"] = "not_loaded"
        r["warnings"].append("Recently updated, but details were not loaded for this crowded view. Zoom in to load them.")
        return r
    if not latest_doc or r["age_minutes"] is None or r["age_minutes"] > STALE_MIN:
        r["status"] = "stale" if obs else "no_data"
        hrs = r["age_minutes"] // 60 if r["age_minutes"] is not None else None
        r["warnings"].append(f"Last update {hrs} h ago: data unavailable" if obs else "Station reports no data")
        return r
    latest = {p: latest_doc["vals"].get(p) for p in cpcb.POLLUTANTS}
    r["latest"] = latest
    pm25, pm10 = latest.get("pm25"), latest.get("pm10")
    if any(v is not None and (v < 0 or v > 1500) for v in latest.values()):
        r["status"] = "invalid"
        r["warnings"].append("Out-of-range pollutant value")
    if pm25 is not None and pm10 is not None and pm10 < pm25 * 0.8:
        r["status"] = "invalid"
        r["warnings"].append("PM10 is lower than PM2.5 (physically inconsistent)")
    if all(v is None for v in latest.values()):
        r["status"] = "no_data"
        r["warnings"].append("No pollutant values")
    if r["status"] != "ok":
        return r
    base = int(now // 3600)
    slots: dict[int, dict] = {d["hour"]: d["vals"] for d in docs}
    r["hours_collected"] = sum(1 for h in range(base - 23, base + 1) if h in slots)
    avgs = {p: cpcb.window_average([(slots.get(h) or {}).get(p) for h in range(base - cpcb.WINDOW[p] + 1, base + 1)], p) for p in cpcb.POLLUTANTS}
    r["averages"] = {k: (round(v, 2) if v is not None else None) for k, v in avgs.items()}
    official = cpcb.compute_aqi(avgs)
    r["aqi"], r["aqi_category"], r["dominant"] = official["aqi"], official["category"], official["dominant"]
    if official["aqi"] is None:
        r["warnings"].append(f"Official CPCB AQI unavailable: only {r['hours_collected']}/24 hourly observations collected (needs 16 for 24h averages)")
        prov = cpcb.compute_aqi(latest)
        r["aqi_provisional"], r["aqi_provisional_category"] = prov["aqi"], prov["category"]
        if prov["aqi"] is None:
            r["warnings"].append("Fewer than 3 pollutants reported: no index can be computed")
    return r


async def load_docs(db, bbox: tuple, now: float) -> dict[int, list]:
    south, west, north, east = bbox
    min_hour = int(now // 3600) - 24
    docs: dict[int, list] = {}
    cur = db.station_observations.find({"lat": {"$gte": south, "$lte": north}, "lng": {"$gte": west, "$lte": east}, "hour": {"$gte": min_hour, "$lte": int(now // 3600) + 1}, "schema": 2}, {"_id": 0})
    async for d in cur:
        docs.setdefault(d["uid"], []).append(d)
    return docs


def flag_duplicates_and_conflicts(readings: list[dict]) -> list[dict]:
    kept: list[dict] = []
    for r in sorted(readings, key=lambda x: (x["status"] != "ok", x["age_minutes"] if x["age_minutes"] is not None else 1e9)):
        dup = next((k for k in kept if haversine_km(k["lat"], k["lng"], r["lat"], r["lng"]) < 0.1 and k["name"].split(",")[0].strip().lower() == r["name"].split(",")[0].strip().lower()), None)
        if dup:
            dup["warnings"].append(f"Duplicate station entry ignored (uid {r['uid']})")
            continue
        kept.append(r)
    ok = [r for r in kept if r["status"] == "ok" and (r["latest"] or {}).get("pm25") is not None]
    for i, a in enumerate(ok):
        for b in ok[i + 1:]:
            pa, pb = a["latest"]["pm25"], b["latest"]["pm25"]
            if haversine_km(a["lat"], a["lng"], b["lat"], b["lng"]) <= 2 and abs(pa - pb) > 60 and max(pa, pb) / max(min(pa, pb), 1) > 2.5:
                for x, y in ((a, b), (b, a)):
                    x["warnings"].append(f"Conflicts with nearby {y['name'].split(',')[0]} (PM2.5 {y['latest']['pm25']} vs {x['latest']['pm25']} µg/m³, <2 km apart)")
                    if x["status"] == "ok":
                        x["status"] = "conflict"
    return kept


async def stations_in_bbox(db, bbox: tuple, refresh: bool = True) -> list[dict]:
    now = time.time()
    meta = await refresh_bbox(db, *bbox) if refresh else []
    docs = await load_docs(db, bbox, now)
    known = {s["uid"] for s in meta}
    for uid, ds in docs.items():
        if uid not in known:
            d = ds[0]
            meta.append({"uid": uid, "lat": d["lat"], "lng": d["lng"], "name": d["name"], "last_seen": None})
    return flag_duplicates_and_conflicts([build_reading(s, docs.get(s["uid"], []), now) for s in meta])


async def best_station_near(db, lat: float, lng: float, radius_km: float = NEAREST_KM, refresh: bool = True) -> Optional[dict]:
    d = 0.4
    readings = await stations_in_bbox(db, (lat - d, lng - d, lat + d, lng + d), refresh=refresh)
    usable = [r for r in readings if r["status"] in ("ok", "conflict") and r["latest"]]
    for r in usable:
        r["distance_km"] = round(haversine_km(lat, lng, r["lat"], r["lng"]), 1)
    usable = [r for r in usable if r["distance_km"] <= radius_km]
    usable.sort(key=lambda r: (r["aqi"] is None, r["distance_km"]))
    try:
        off = (await official.official_in_bbox((lat - d, lng - d, lat + d, lng + d)))["stations"]
    except Exception:
        off = []
    for r in off:
        r["distance_km"] = round(haversine_km(lat, lng, r["lat"], r["lng"]), 1)
    off = sorted([r for r in off if r["status"] == "ok" and r["aqi"] is not None and r["distance_km"] <= radius_km], key=lambda r: r["distance_km"])
    return off[0] if off else (usable[0] if usable else None)


async def poll_loop(db):
    await asyncio.sleep(30)
    while True:
        for _, lat, lng in POLL_POINTS:
            try:
                await refresh_bbox(db, lat - 0.4, lng - 0.4, lat + 0.4, lng + 0.4)
            except Exception as exc:
                logger.warning("station poll failed: %r", exc)
            await asyncio.sleep(2)
        await asyncio.sleep(45 * 60)


def build_router(require_user, db) -> APIRouter:
    router = APIRouter(prefix="/api/stations")

    @router.get("/viewport")
    async def viewport(south: float, west: float, north: float, east: float, _: dict = Depends(require_user)):
        if not (-90 <= south < north <= 90 and -180 <= west < east <= 180) or north - south > MAX_SPAN_DEG or east - west > MAX_SPAN_DEG * 1.6:
            raise HTTPException(status_code=422, detail="Invalid or too large viewport; zoom in")
        bbox = (math.floor(south * 10) / 10, math.floor(west * 10) / 10, math.ceil(north * 10) / 10, math.ceil(east * 10) / 10)
        waqi_on = bool(os.environ.get("WAQI_API_TOKEN", "").strip())
        off = {"status": "not_configured", "stations": []}
        try:
            off = await official.official_in_bbox(bbox)
        except Exception as exc:
            logger.warning("official viewport failed: %s", type(exc).__name__)
            off = {"status": "error", "stations": []}
        if not waqi_on and off["status"] != "ok":
            return {"status": "not_configured", "bbox": bbox, "stations": [], "counts": {}, "official": off["status"]}
        readings: list[dict] = []
        if waqi_on:
            try:
                readings = await stations_in_bbox(db, bbox)
            except Exception as exc:
                logger.warning("viewport failed: %r", exc)
                if off["status"] != "ok":
                    return {"status": "error", "bbox": bbox, "stations": [], "counts": {}, "official": off["status"]}
        readings = official.merge_with_waqi(off["stations"], readings, haversine_km)
        counts: dict[str, int] = {}
        for r in readings:
            counts[r["status"]] = counts.get(r["status"], 0) + 1
        return {"status": "ok", "bbox": bbox, "fetched_at": datetime.now(timezone.utc).isoformat(), "stations": readings, "counts": counts, "official": off["status"],
                "note": "Station concentrations are derived from WAQI sub-indices of provider data; CPCB AQI is computed by VayuHealth."}

    return router
