"""Nearby healthcare facilities for users: admin-verified VayuHealth listings + public OpenStreetMap listings (not verified).

Privacy: only aggregate counters are stored (per facility per day, per ~11 km grid cell per day); no user ids."""

import asyncio
import hashlib
import logging
import os
import re
import time
from datetime import datetime, timezone
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

import billing
from stations import haversine_km

logger = logging.getLogger(__name__)

OVERPASS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
            "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"]
UA = "VayuHealth/1.0 (environmental health dashboard)"
OSM_TTL = 24 * 3600
TIMEOUT = httpx.Timeout(25.0, connect=6.0)
RESP_RE = re.compile(r"pulmo|respirat|chest|lung|\btb\b|tubercul|asthma|allerg", re.I)
NON_RESP_RE = re.compile(r"\beye\b|netra|dental|dentist|\bdent|ortho|derma|skin|cosmet|\bivf\b|fertility|maternity|veterin|\bvet\b|physio|hair|laser", re.I)
TYPE_LABEL = {"hospital": "Hospital", "respiratory_clinic": "Respiratory clinic", "clinic": "Clinic", "dispensary": "Dispensary", "doctor": "Doctor"}
GUIDANCE = ("High AQI on its own does not mean you need hospital care. Most people can protect themselves by reducing outdoor exposure. "
            "Seek medical care if you have symptoms such as breathlessness, chest pain or tightness, wheezing that does not settle, "
            "or if you have asthma, COPD or heart disease and your symptoms worsen. In an emergency call 112 (or 108 for an ambulance).")

_mem: dict[str, tuple[float, list]] = {}
_fail: dict[str, float] = {}
FAIL_TTL = 5 * 60


def today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def directions_url(lat: float, lng: float) -> str:
    return f"https://www.google.com/maps/dir/?api=1&destination={lat:.6f},{lng:.6f}"


def osm_type(tags: dict) -> str:
    a, h = tags.get("amenity", ""), tags.get("healthcare", "")
    if a == "hospital" or h == "hospital":
        return "hospital"
    if a == "doctors" or h == "doctor":
        return "doctor"
    return "clinic"


def parse_osm(elements: list[dict], lat: float, lng: float) -> list[dict]:
    out, seen = [], set()
    for e in elements:
        tags = e.get("tags") or {}
        name = (tags.get("name") or tags.get("name:en") or "").strip()
        plat = e.get("lat") or (e.get("center") or {}).get("lat")
        plng = e.get("lon") or (e.get("center") or {}).get("lon")
        if not name or plat is None or plng is None:
            continue
        key = (name.lower(), round(plat, 3), round(plng, 3))
        if key in seen:
            continue
        seen.add(key)
        spec = [s.strip().replace("_", " ") for s in re.split(r"[;,]", tags.get("healthcare:speciality", "")) if s.strip()]
        kind = osm_type(tags)
        respiratory = bool(RESP_RE.search(name) or RESP_RE.search(" ".join(spec)))
        addr = ", ".join(x for x in (tags.get("addr:housenumber"), tags.get("addr:street"), tags.get("addr:suburb") or tags.get("addr:district"), tags.get("addr:city")) if x)
        out.append({"id": f"osm-{e['type']}-{e['id']}", "name": name, "type": "respiratory_clinic" if respiratory and kind != "hospital" else kind,
                    "type_label": TYPE_LABEL["respiratory_clinic" if respiratory and kind != "hospital" else kind],
                    "specialties": spec, "respiratory": respiratory, "unrelated": bool(not respiratory and NON_RESP_RE.search(name + " " + " ".join(spec))), "emergency": tags.get("emergency") == "yes",
                    "phone": tags.get("phone") or tags.get("contact:phone") or None, "website": tags.get("website") or tags.get("contact:website") or None,
                    "address": addr or None, "hours": tags.get("opening_hours"), "lat": plat, "lng": plng,
                    "distance_km": round(haversine_km(lat, lng, plat, plng), 1), "directions_url": directions_url(plat, plng),
                    "verified": False, "source": "OpenStreetMap (public listing, not verified)",
                    "source_url": f"https://www.openstreetmap.org/{e['type']}/{e['id']}"})
    return out


def priority(f: dict) -> tuple:
    """Verified first, then respiratory-relevant, then hospitals with emergency, hospitals, clinics, doctors; then distance."""
    t = {"respiratory_clinic": 0, "hospital": 1, "clinic": 2, "dispensary": 3, "doctor": 3}.get(f["type"], 4)
    rel = 0 if f.get("respiratory") else (3 if f.get("unrelated") else (1 if f["type"] == "hospital" and f.get("emergency") else 2))
    band = 0 if f["distance_km"] <= 3 else (1 if f["distance_km"] <= 8 else 2)
    plan_rank = 0 if f.get("plan") == "clinic" else 1  # Clinic/Hospital plan: priority placement among verified listings in the same distance band
    return (0 if f["verified"] else 1, band, plan_rank, rel, t, f["distance_km"])


async def fetch_osm(db, lat: float, lng: float, radius_km: float) -> dict:
    key = f"{round(lat * 20) / 20}:{round(lng * 20) / 20}:{int(radius_km)}"
    hit = _mem.get(key)
    if hit and time.time() - hit[0] < OSM_TTL:
        return {"status": "ok", "elements": hit[1], "cached": True}
    doc = await db.osm_cache.find_one({"key": key}, {"_id": 0})
    if doc and time.time() - doc["at"] < OSM_TTL:
        _mem[key] = (doc["at"], doc["elements"])
        return {"status": "ok", "elements": doc["elements"], "cached": True}
    fail = _fail.get(key)
    if fail and time.time() - fail < FAIL_TTL:
        return {"status": "stale" if doc else "error", "elements": doc["elements"] if doc else []}
    r_m = int(radius_km * 1000)
    if radius_km > 10:  # wide areas: hospitals and respiratory specialists only, keeps the public query light
        q = (f'[out:json][timeout:20];(nwr["amenity"="hospital"](around:{r_m},{lat},{lng});nwr["healthcare"="hospital"](around:{r_m},{lat},{lng});'
             f'nwr["healthcare:speciality"~"pulmo|respir|chest",i](around:{r_m},{lat},{lng}););out center tags;')
    else:
        q = (f'[out:json][timeout:20];(nwr["amenity"~"^(hospital|clinic|doctors)$"](around:{r_m},{lat},{lng});'
             f'nwr["healthcare"~"^(hospital|clinic|doctor|centre)$"](around:{r_m},{lat},{lng}););out center tags;')
    started = time.time()
    async with httpx.AsyncClient(timeout=TIMEOUT, headers={"User-Agent": UA}) as client:
        for url in OVERPASS:
            if time.time() - started > 40:
                break
            try:
                r = await client.post(url, data={"data": q})
                if r.status_code != 200 or not r.headers.get("content-type", "").startswith("application/json"):
                    logger.info("overpass %s returned %s %s", url, r.status_code, r.headers.get("content-type", ""))
                    continue
                els = [{k: e.get(k) for k in ("type", "id", "lat", "lon", "center", "tags")} for e in r.json().get("elements", [])]
                at = time.time()
                _mem[key] = (at, els)
                await db.osm_cache.update_one({"key": key}, {"$set": {"key": key, "at": at, "elements": els}}, upsert=True)
                return {"status": "ok", "elements": els, "cached": False}
            except (httpx.HTTPError, ValueError) as exc:
                logger.info("overpass %s failed: %s", url, type(exc).__name__)
    _fail[key] = time.time()
    if doc:
        return {"status": "stale", "elements": doc["elements"], "cached": True}
    return {"status": "error", "elements": []}


async def verified_near(db, lat: float, lng: float, radius_km: float) -> list[dict]:
    d = radius_km / 111 + 0.05
    docs = await db.facilities.find({"verification.status": "verified", "lat": {"$gte": lat - d, "$lte": lat + d},
                                     "lng": {"$gte": lng - d * 1.3, "$lte": lng + d * 1.3}}, {"_id": 0}).to_list(200)
    out = []
    for f in docs:
        dist = haversine_km(lat, lng, f["lat"], f["lng"])
        if dist > radius_km:
            continue
        org = await db.organizations.find_one({"id": f["org_id"]}, {"_id": 0})
        state = await billing.subscription_state(db, org)
        if not billing.is_active(state):
            continue
        spec = f.get("specialties") or []
        out.append({"id": f["id"], "name": f["name"], "type": f["facility_type"], "type_label": TYPE_LABEL.get(f["facility_type"], "Clinic"),
                    "specialties": spec, "respiratory": f["facility_type"] == "respiratory_clinic" or bool(RESP_RE.search(" ".join(spec))),
                    "emergency": bool(f.get("emergency")), "phone": f.get("phone"), "website": f.get("website"), "address": f.get("address"),
                    "hours": f.get("hours"), "lat": f["lat"], "lng": f["lng"], "distance_km": round(dist, 1),
                    "directions_url": directions_url(f["lat"], f["lng"]), "verified": True, "plan": state.get("plan"),
                    "source": "VayuHealth verified (registration checked by admin)", "verified_at": f["verification"].get("reviewed_at")})
    return out


async def bump(db, coll: str, flt: dict, field: str) -> None:
    await db[coll].update_one(flt, {"$inc": {field: 1}}, upsert=True)  # upsert copies the equality fields


async def first_today(db, *parts) -> bool:
    """True the first time this (user, item, action) is seen today. Stores only a salted hash that expires after ~2 days."""
    salt = os.environ.get("JWT_SECRET", "")
    h = hashlib.sha256(("|".join(map(str, parts)) + "|" + today() + "|" + salt).encode()).hexdigest()
    try:
        await db.care_dedupe.insert_one({"_id": h, "at": datetime.now(timezone.utc)})
        return True
    except DuplicateKeyError:
        return False


class TrackIn(BaseModel):
    facility_id: str = Field(..., max_length=80)
    action: Literal["directions", "call"]


def build_router(require_user, db) -> APIRouter:
    router = APIRouter(prefix="/api/care")

    @router.get("/nearby")
    async def nearby(lat: float, lng: float, radius_km: float = 10, ctx: dict = Depends(require_user)):
        if not (-90 <= lat <= 90 and -180 <= lng <= 180) or not (1 <= radius_km <= 25):
            raise HTTPException(422, "Invalid coordinates or radius (1–25 km)")
        osm, verified = await asyncio.gather(fetch_osm(db, lat, lng, radius_km), verified_near(db, lat, lng, radius_km))
        public = parse_osm(osm["elements"], lat, lng)
        public = [p for p in public if not any(haversine_km(p["lat"], p["lng"], v["lat"], v["lng"]) < 0.1 for v in verified)]
        items = sorted(verified, key=priority) + sorted(public, key=priority)[:40]
        day = today()
        for v in verified:  # one impression per user per facility per day; the user id is never stored
            if await first_today(db, "imp", ctx["user_id"], v["id"]):
                await bump(db, "facility_stats", {"facility_id": v["id"], "date": day}, "impressions")
        cell = f"{round(lat, 1)}:{round(lng, 1)}"
        if await first_today(db, "search", ctx["user_id"], cell):  # each user once per cell per day
            await bump(db, "care_search_stats", {"cell": cell, "lat": round(lat, 1), "lng": round(lng, 1), "date": day}, "count")
        return {"items": items, "counts": {"verified": len(verified), "public": len(public)}, "osm_status": osm["status"], "public_scope": "hospitals and respiratory specialists" if radius_km > 10 else "hospitals, clinics and doctors",
                "radius_km": radius_km, "guidance": GUIDANCE, "fetched_at": datetime.now(timezone.utc).isoformat(),
                "sources": [{"name": "VayuHealth verified listings", "note": "Registration checked by a VayuHealth admin; listed while the facility's plan is active."},
                            {"name": "OpenStreetMap contributors (ODbL)", "url": "https://www.openstreetmap.org/copyright",
                             "note": "Public community listings; details may be incomplete or out of date and are not verified by VayuHealth."}]}

    @router.post("/track")
    async def track(body: TrackIn, ctx: dict = Depends(require_user)):
        if body.facility_id.startswith("osm-"):
            return {"ok": True}
        if await db.facilities.find_one({"id": body.facility_id, "verification.status": "verified"}, {"_id": 1}) \
                and await first_today(db, "trk", ctx["user_id"], body.facility_id, body.action):  # once per user/facility/action/day
            await bump(db, "facility_stats", {"facility_id": body.facility_id, "date": today()}, body.action)
        return {"ok": True}

    return router
