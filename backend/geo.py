import asyncio
import re
import time

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

NOMINATIM = "https://nominatim.openstreetmap.org/reverse"
UA = "VayuHealth/1.0 (environmental health dashboard)"
TTL = 24 * 3600
_cache: dict = {}
_lock = asyncio.Lock()
_last = [0.0]

LOCALITY_KEYS = ("neighbourhood", "quarter", "suburb", "city_district", "village", "hamlet")
ADMIN = re.compile(r"\b(ward|zone)\b", re.I)
CITY_KEYS = ("city", "town", "municipality", "county", "state_district")


def parse_address(d: dict) -> dict:
    a = d.get("address") or {}
    pick = lambda keys: next((a[k] for k in keys if a.get(k)), None)
    names = [a[k] for k in LOCALITY_KEYS if a.get(k)]
    locality = next((n for n in names if not ADMIN.search(n)), names[0] if names else None)
    return {
        "locality": locality,
        "city": pick(CITY_KEYS),
        "state": a.get("state"),
        "country": a.get("country"),
        "country_code": (a.get("country_code") or "").upper() or None,
        "display_name": d.get("display_name"),
        "provider": "OpenStreetMap Nominatim",
    }


def build_router(require_user) -> APIRouter:
    router = APIRouter(prefix="/api/geo")

    @router.get("/reverse")
    async def reverse(lat: float = Query(..., ge=-90, le=90), lng: float = Query(..., ge=-180, le=180), user=Depends(require_user)):
        key = (round(lat, 3), round(lng, 3))
        hit = _cache.get(key)
        if hit and time.time() - hit[0] < TTL:
            return hit[1]
        async with _lock:
            wait = 1.1 - (time.time() - _last[0])
            if wait > 0:
                await asyncio.sleep(wait)
            _last[0] = time.time()
            try:
                async with httpx.AsyncClient(timeout=8, headers={"User-Agent": UA}) as c:
                    r = await c.get(NOMINATIM, params={"lat": lat, "lon": lng, "format": "jsonv2", "zoom": 16, "addressdetails": 1, "accept-language": "en"})
                r.raise_for_status()
                data = r.json()
            except Exception:
                raise HTTPException(502, "Reverse geocoding is unavailable right now")
        if data.get("error"):
            raise HTTPException(404, "No place found for these coordinates")
        out = {"lat": lat, "lng": lng, **parse_address(data)}
        _cache[key] = (time.time(), out)
        return out

    return router
