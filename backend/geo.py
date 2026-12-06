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


async def _nominatim(url: str, params: dict):
    async with _lock:
        wait = 1.1 - (time.time() - _last[0])
        if wait > 0:
            await asyncio.sleep(wait)
        _last[0] = time.time()
        try:
            async with httpx.AsyncClient(timeout=8, headers={"User-Agent": UA}) as c:
                r = await c.get(url, params={"format": "jsonv2", "addressdetails": 1, "accept-language": "en", **params})
            r.raise_for_status()
            return r.json()
        except Exception:
            raise HTTPException(502, "Place lookup is unavailable right now")


async def reverse_place(lat: float, lng: float) -> dict:
    key = (round(lat, 3), round(lng, 3))
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    data = await _nominatim(NOMINATIM, {"lat": lat, "lon": lng, "zoom": 16})
    if data.get("error"):
        raise HTTPException(404, "No place found for these coordinates")
    out = {"lat": lat, "lng": lng, **parse_address(data)}
    _cache[key] = (time.time(), out)
    return out


def place_label(p: dict) -> str:
    parts = [x for x in (p.get("locality"), p.get("city"), p.get("state")) if x]
    return ", ".join(dict.fromkeys(parts)) or (p.get("display_name") or "")[:80]


def build_router(require_user) -> APIRouter:
    router = APIRouter(prefix="/api/geo")

    @router.get("/reverse")
    async def reverse(lat: float = Query(..., ge=-90, le=90), lng: float = Query(..., ge=-180, le=180), user=Depends(require_user)):
        return await reverse_place(lat, lng)

    @router.get("/search")
    async def search(q: str = Query(..., min_length=3, max_length=120), user=Depends(require_user)):
        key = ("q", q.strip().lower())
        hit = _cache.get(key)
        if hit and time.time() - hit[0] < 3600:
            return hit[1]
        data = await _nominatim("https://nominatim.openstreetmap.org/search", {"q": q.strip(), "limit": 5})
        def label(d):
            a = parse_address(d)
            parts = [x for x in (d.get("name") or a.get("locality"), a.get("city"), a.get("state")) if x]
            return ", ".join(dict.fromkeys(parts)) or place_label(a)

        out = {"results": [{"lat": float(d["lat"]), "lng": float(d["lon"]), **parse_address(d), "label": label(d)} for d in data if d.get("lat")]}
        _cache[key] = (time.time(), out)
        return out

    return router
