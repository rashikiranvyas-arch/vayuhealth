import logging
import math
import time

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

logger = logging.getLogger(__name__)

OSRM = "https://router.project-osrm.org/route/v1/driving/{a};{b}"
UA = "VayuHealth/1.0 (commute route)"
TTL = 3600
MAX_KM = 150
_cache: dict = {}


def haversine_km(lat1, lng1, lat2, lng2) -> float:
    p = math.pi / 180
    x = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lng2 - lng1) * p / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(x))


def pick_waypoints(coords: list[list[float]]) -> list[dict]:
    """Evenly spaced points (by distance along the path), always including both ends; 3 to 7 points."""
    cum = [0.0]
    for a, b in zip(coords, coords[1:]):
        cum.append(cum[-1] + haversine_km(a[0], a[1], b[0], b[1]))
    total = cum[-1]
    n = max(3, min(7, round(total / 4) + 1))
    out = []
    for i in range(n):
        target = total * i / (n - 1)
        j = min(range(len(cum)), key=lambda k: abs(cum[k] - target))
        out.append({"lat": round(coords[j][0], 5), "lng": round(coords[j][1], 5), "km": round(cum[j], 1)})
    return out


def thin(coords: list[list[float]], limit: int = 200) -> list[list[float]]:
    if len(coords) <= limit:
        return coords
    step = math.ceil(len(coords) / limit)
    return coords[::step] + ([coords[-1]] if (len(coords) - 1) % step else [])


def straight_line(a: tuple, b: tuple) -> dict:
    d = haversine_km(*a, *b)
    coords = [[a[0] + (b[0] - a[0]) * t / 20, a[1] + (b[1] - a[1]) * t / 20] for t in range(21)]
    return {"kind": "straight_line", "provider": "Straight line (road route unavailable)", "distance_km": round(d, 1), "duration_min": None,
            "coordinates": coords, "waypoints": pick_waypoints(coords)}


async def road_route(a: tuple, b: tuple) -> dict:
    url = OSRM.format(a=f"{a[1]},{a[0]}", b=f"{b[1]},{b[0]}")
    async with httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=5.0), headers={"User-Agent": UA}) as c:
        r = await c.get(url, params={"overview": "full", "geometries": "geojson", "steps": "false"})
    r.raise_for_status()
    data = r.json()
    rt = (data.get("routes") or [None])[0]
    if data.get("code") != "Ok" or not rt:
        raise ValueError("no route")
    coords = [[y, x] for x, y in rt["geometry"]["coordinates"]]
    return {"kind": "road", "provider": "OSRM on OpenStreetMap data (driving)", "distance_km": round(rt["distance"] / 1000, 1), "duration_min": round(rt["duration"] / 60),
            "coordinates": thin(coords), "waypoints": pick_waypoints(coords)}


def build_router(require_user) -> APIRouter:
    router = APIRouter(prefix="/api/route")

    @router.get("")
    async def get_route(from_lat: float = Query(..., ge=-90, le=90), from_lng: float = Query(..., ge=-180, le=180),
                        to_lat: float = Query(..., ge=-90, le=90), to_lng: float = Query(..., ge=-180, le=180), _: dict = Depends(require_user)):
        a, b = (round(from_lat, 4), round(from_lng, 4)), (round(to_lat, 4), round(to_lng, 4))
        if haversine_km(*a, *b) > MAX_KM:
            raise HTTPException(422, f"Places are more than {MAX_KM} km apart; commute comparison is for daily routes")
        hit = _cache.get((a, b))
        if hit and time.time() - hit[0] < TTL:
            return hit[1]
        try:
            out = await road_route(a, b)
        except Exception as exc:
            logger.warning("route lookup failed: %s", type(exc).__name__)
            out = straight_line(a, b)
        out["from"], out["to"] = {"lat": a[0], "lng": a[1]}, {"lat": b[0], "lng": b[1]}
        if out["kind"] == "road":
            if len(_cache) > 200:
                _cache.pop(next(iter(_cache)))
            _cache[(a, b)] = (time.time(), out)
        return out

    return router
