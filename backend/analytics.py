"""Business analytics built only from real provider data (Open-Meteo CAMS model + station observations).

Nothing here invents patient numbers, health outcomes or forecasts: every value is either a provider value,
a CPCB-method AQI computed from provider values, or a clearly labelled ratio/aggregate of them."""

import math
import statistics
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

import httpx

import cpcb
import official
import stations
from environment import AIR_URL, TIMEOUT, _get_json, cache_get, cache_put, make_summary, merge_hours

HOURLY = "pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone"
MODEL_PROVIDER = "Open-Meteo Air Quality API (CAMS global atmospheric model)"
MODEL_URL = "https://open-meteo.com/en/docs/air-quality-api"
BAND_ORDER = [b[2] for b in cpcb.BANDS]  # Good .. Severe
RISK_LABEL = {"Good": "Low", "Satisfactory": "Low", "Moderate": "Moderate", "Poor": "High", "Very Poor": "Very high", "Severe": "Extreme"}

SOURCES = {
    "cpcb": {"org": "Central Pollution Control Board (India)", "title": "National Air Quality Index (NAQI) – method and health statements",
             "url": "https://cpcb.nic.in/National-Air-Quality-Index/", "date": "2014"},
    "who_aqg": {"org": "World Health Organization", "title": "WHO global air quality guidelines (PM2.5, PM10, O3, NO2, SO2, CO)",
                "url": "https://www.who.int/publications/i/item/9789240034228", "date": "22 Sep 2021"},
    "ncdc": {"org": "MoHFW · NCDC / NPCCHH (India)", "title": "Health Advisory on Air Pollution under NPCCHH",
             "url": "https://ncdc.mohfw.gov.in/uploads/pdf/air2.pdf", "date": "1 Nov 2025"},
    "niosh": {"org": "CDC / NIOSH (USA)", "title": "Wildfire smoke and outdoor workers",
              "url": "https://www.cdc.gov/niosh/outdoor-workers/about/wildfire-smoke.html", "date": None},
    "epa": {"org": "US EPA", "title": "Guide to Air Cleaners in the Home", "url": "https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home", "date": None},
    "caqm": {"org": "Commission for Air Quality Management (Delhi NCR)", "title": "Graded Response Action Plan (GRAP)",
             "url": "https://caqm.nic.in/", "date": None},
}


def iso_ms(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, timezone.utc).isoformat()


def band_rank(category: Optional[str]) -> int:
    return BAND_ORDER.index(category) if category in BAND_ORDER else -1


def round1(v):
    return None if v is None else round(v, 1)


def mean(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


# ---------------------------------------------------------------- data fetch
async def fetch_series(lat: float, lng: float) -> dict:
    """Hourly model series: past 31 days + 5 forecast days, CPCB rolling AQI per hour. Cached 10 min."""
    key = f"biz:{round(lat, 2)}:{round(lng, 2)}"
    hit = cache_get(key)
    if hit:
        return hit
    params = {"latitude": lat, "longitude": lng, "hourly": HOURLY, "past_days": 31, "forecast_days": 5, "timezone": "auto", "timeformat": "unixtime"}
    out = {"status": "error", "hours": [], "offset": 19800, "raw": None, "fetched_at": int(time.time() * 1000)}
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            raw = await _get_json(client, AIR_URL, params)
        hours = merge_hours(None, raw.get("hourly"))
        out.update(status="ok" if hours else "error", hours=hours, offset=int(raw.get("utc_offset_seconds") or 0),
                   raw={"latitude": raw.get("latitude"), "longitude": raw.get("longitude")}, timezone=raw.get("timezone"))
    except Exception:
        out["status"] = "error"
    if out["status"] == "ok":
        cache_put(key, out)
    return out


async def nearby_station_readings(db, lat: float, lng: float, radius_km: float) -> dict:
    """Observed station readings within radius (official CPCB feed if configured, WAQI relay otherwise)."""
    import os
    d = min(0.6, radius_km / 111 + 0.05)
    bbox = (lat - d, lng - d, lat + d, lng + d)
    waqi_on = bool(os.environ.get("WAQI_API_TOKEN", "").strip())
    off = {"status": "not_configured", "stations": []}
    try:
        off = await official.official_in_bbox(bbox)
    except Exception:
        off = {"status": "error", "stations": []}
    readings = []
    if waqi_on:
        try:
            readings = await stations.stations_in_bbox(db, bbox)
        except Exception:
            readings = []
    merged = official.merge_with_waqi(off.get("stations", []), readings, stations.haversine_km)
    rows = []
    for r in merged:
        dist = stations.haversine_km(lat, lng, r["lat"], r["lng"])
        if dist > radius_km or r.get("status") not in ("ok", "conflict"):
            continue
        latest = r.get("latest") or {}
        aqi, cat, provisional = r.get("aqi"), r.get("aqi_category"), False
        if aqi is None and r.get("aqi_provisional") is not None:
            aqi, cat, provisional = r["aqi_provisional"], r["aqi_provisional_category"], True
        if aqi is None:
            continue
        rows.append({"name": r["name"], "lat": r["lat"], "lng": r["lng"], "distance_km": round(dist, 1), "aqi": aqi, "category": cat,
                     "provisional": provisional, "pm25": round1(latest.get("pm25")), "pm10": round1(latest.get("pm10")),
                     "observed_at": r.get("observed_at"), "provider": r.get("provider"), "via": r.get("source_via", "WAQI relay"),
                     "kind": "observed", "status": r["status"]})
    rows.sort(key=lambda x: -x["aqi"])
    status = "ok" if rows else ("not_configured" if not waqi_on and off.get("status") != "ok" else "no_station")
    return {"status": status, "stations": rows}


async def model_cells(lat: float, lng: float, radius_km: float) -> list[dict]:
    """Distinct CAMS model cells covering the area (3x3 sample, deduplicated by model grid point)."""
    step = max(0.05, radius_km / 111 * 0.7)
    dirs = [("Centre", 0, 0), ("North", 1, 0), ("South", -1, 0), ("East", 0, 1), ("West", 0, -1), ("North-east", 1, 1), ("North-west", 1, -1), ("South-east", -1, 1), ("South-west", -1, -1)]
    pts = [(n, round(lat + a * step, 3), round(lng + b * step / max(0.2, math.cos(math.radians(lat))), 3)) for n, a, b in dirs]
    key = "bizcells:" + ";".join(f"{a}:{b}" for _, a, b in pts)
    hit = cache_get(key)
    if hit is not None:
        return hit
    params = {"latitude": ",".join(str(a) for _, a, _ in pts), "longitude": ",".join(str(b) for _, _, b in pts),
              "hourly": HOURLY, "past_hours": 24, "forecast_hours": 2, "timeformat": "unixtime"}
    cells: dict[tuple, dict] = {}
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            data = await _get_json(client, AIR_URL, params)
        now_ms = int(time.time() * 1000)
        for (name, _, _), row in zip(pts, data if isinstance(data, list) else [data]):
            hours = [h for h in merge_hours(None, row.get("hourly")) if h["ts"] <= now_ms]
            if not hours or hours[-1].get("aqi") is None:
                continue
            g = (row.get("latitude"), row.get("longitude"))
            if g in cells:
                cells[g]["covers"].append(name)
                continue
            cur = hours[-1]
            cells[g] = {"label": name, "covers": [name], "grid_lat": g[0], "grid_lng": g[1], "aqi": cur["aqi"], "category": cur["aqi_category"],
                        "pm25": round1(cur["pm25"]), "pm10": round1(cur["pm10"]), "valid_time": iso_ms(cur["ts"]), "kind": "modelled"}
    except Exception:
        return []
    out = sorted(cells.values(), key=lambda c: -c["aqi"])
    cache_put(key, out)
    return out


# ---------------------------------------------------------------- pure analytics
def local_date(ts_ms: int, offset: int) -> str:
    return datetime.fromtimestamp(ts_ms / 1000 + offset, timezone.utc).strftime("%Y-%m-%d")


def split_hours(hours: list[dict], now_ms: int):
    past = [h for h in hours if h["ts"] <= now_ms]
    future = [h for h in hours if h["ts"] > now_ms]
    return past, future


def daily_stats(hours: list[dict], offset: int, now_ms: int) -> list[dict]:
    """Per local day: mean PM2.5/PM10 and CPCB AQI of the 24h window ending that day (needs >=16 valid hours)."""
    days: dict[str, list] = {}
    for h in hours:
        days.setdefault(local_date(h["ts"], offset), []).append(h)
    today = local_date(now_ms, offset)
    out = []
    for day in sorted(days):
        hs = days[day]
        pm25 = [h["pm25"] for h in hs if h.get("pm25") is not None]
        pm10 = [h["pm10"] for h in hs if h.get("pm10") is not None]
        if len(pm25) < 16 or len(pm10) < 16:
            continue
        last = next((h for h in reversed(hs) if h.get("aqi") is not None), None)
        kind = "forecast" if day > today else ("today" if day == today else "past")
        if kind == "today":
            kind = "mixed"
        out.append({"date": day, "pm25": round1(mean(pm25)), "pm10": round1(mean(pm10)), "aqi": last["aqi"] if last else None,
                    "category": last["aqi_category"] if last else None, "max_aqi": max((h["aqi"] for h in hs if h.get("aqi") is not None), default=None),
                    "hours": len(pm25), "kind": kind})
    return out


def diurnal_pattern(hours: list[dict], offset: int, now_ms: int) -> list[dict]:
    """Average PM2.5/PM10 by local hour of day over the past 30 days (model)."""
    buckets: dict[int, dict] = {h: {"pm25": [], "pm10": []} for h in range(24)}
    cutoff = now_ms - 30 * 86400 * 1000
    for h in hours:
        if not (cutoff <= h["ts"] <= now_ms):
            continue
        hr = datetime.fromtimestamp(h["ts"] / 1000 + offset, timezone.utc).hour
        if h.get("pm25") is not None:
            buckets[hr]["pm25"].append(h["pm25"])
        if h.get("pm10") is not None:
            buckets[hr]["pm10"].append(h["pm10"])
    return [{"hour": k, "pm25": round1(mean(v["pm25"])), "pm10": round1(mean(v["pm10"])), "samples": len(v["pm25"])} for k, v in buckets.items()]


def hourly_window(hours: list[dict], now_ms: int, back_h: int = 48, ahead_h: int = 120) -> list[dict]:
    lo, hi = now_ms - back_h * 3600 * 1000, now_ms + ahead_h * 3600 * 1000
    return [{"ts": h["ts"], "pm25": round1(h.get("pm25")), "pm10": round1(h.get("pm10")), "aqi": h.get("aqi"), "category": h.get("aqi_category"),
             "kind": "forecast" if h["ts"] > now_ms else "modelled"} for h in hours if lo <= h["ts"] <= hi]


def demand_level(category: Optional[str], ratio: Optional[float]) -> str:
    r = band_rank(category)
    if r < 0 or ratio is None:
        return "Unknown"
    if r >= 4 or (r >= 3 and ratio >= 1.5):
        return "High"
    if r >= 3 or ratio >= 1.25:
        return "Elevated"
    if r <= 1 and ratio < 1.1:
        return "Low"
    return "Typical"


def demand_indicator(daily: list[dict]) -> dict:
    """Exposure-based respiratory-service demand INDICATOR (relative, unitless). Not a patient count."""
    past = [d for d in daily if d["kind"] == "past" and d["pm25"] is not None][-30:]
    if len(past) < 7:
        return {"status": "insufficient_data", "baseline_pm25": None, "days": []}
    baseline = statistics.median(d["pm25"] for d in past)
    rows = []
    for d in [x for x in daily if x["kind"] == "past"][-14:] + [x for x in daily if x["kind"] in ("mixed", "forecast")]:
        ratio = d["pm25"] / baseline if baseline else None
        rows.append({"date": d["date"], "kind": d["kind"], "pm25": d["pm25"], "aqi": d["aqi"], "category": d["category"],
                     "index": round(ratio * 100) if ratio is not None else None, "level": demand_level(d["category"], ratio)})
    return {"status": "ok", "baseline_pm25": round1(baseline), "baseline_days": len(past), "days": rows,
            "label": "Exposure-based demand indicator (relative to this area's own 30-day median PM2.5). NOT a count or forecast of patients.",
            "method": ("Index = day's mean PM2.5 ÷ 30-day median PM2.5 × 100. Level combines the day's CPCB AQI band with this ratio: "
                       "High = Very Poor/Severe, or Poor with ≥1.5× baseline; Elevated = Poor, or ≥1.25× baseline; Low = Good/Satisfactory and <1.1×; else Typical."),
            "evidence": ("WHO's 2021 guidelines review evidence that short-term increases in PM2.5/PM10 are associated with more respiratory "
                         "hospital admissions and emergency visits at population level; CPCB health statements describe breathing discomfort from 'Poor' upward. "
                         "The size of any effect in your area is unknown and is not estimated here."),
            "sources": ["who_aqg", "cpcb"]}


def parse_hm(s: str) -> tuple[int, int]:
    h, m = s.split(":")
    return int(h), int(m)


def shift_window_ms(day: str, start: str, end: str, offset: int) -> tuple[int, int]:
    d = datetime.strptime(day, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    sh, sm = parse_hm(start)
    eh, em = parse_hm(end)
    s = d + timedelta(hours=sh, minutes=sm)
    e = d + timedelta(hours=eh, minutes=em)
    if e <= s:
        e += timedelta(days=1)
    return int((s.timestamp() - offset) * 1000), int((e.timestamp() - offset) * 1000)


def shift_exposure(hours: list[dict], shifts: list[dict], offset: int, now_ms: int, days_back: int = 7, days_ahead: int = 3) -> list[dict]:
    """Aggregated environmental exposure per shift and day (site level, no individual data)."""
    today = datetime.strptime(local_date(now_ms, offset), "%Y-%m-%d")
    rows = []
    for k in range(-days_back, days_ahead + 1):
        day = (today + timedelta(days=k)).strftime("%Y-%m-%d")
        for sh in shifts:
            s_ms, e_ms = shift_window_ms(day, sh["start"], sh["end"], offset)
            hs = [h for h in hours if s_ms <= h["ts"] < e_ms and h.get("pm25") is not None]
            span = max(1, round((e_ms - s_ms) / 3600000))
            if len(hs) < max(1, span // 2):
                continue
            poor = sum(1 for h in hs if (h.get("aqi") or 0) >= 201)
            kind = "forecast" if s_ms > now_ms else ("past" if e_ms <= now_ms else "in_progress")
            workers = sh.get("workers")
            rows.append({"date": day, "shift": sh["name"], "shift_id": sh.get("id"), "start": sh["start"], "end": sh["end"], "kind": kind,
                         "hours": len(hs), "pm25_avg": round1(mean([h["pm25"] for h in hs])), "pm10_avg": round1(mean([h.get("pm10") for h in hs])),
                         "max_aqi": max((h["aqi"] for h in hs if h.get("aqi") is not None), default=None),
                         "hours_poor_or_worse": poor, "workers": workers, "worker_hours_poor_or_worse": poor * workers if workers else None})
    return rows


def risk_forecast(hours: list[dict], now_ms: int, offset: int) -> dict:
    _, future = split_hours(hours, now_ms)
    next24 = [h for h in future if h["ts"] <= now_ms + 24 * 3600 * 1000 and h.get("aqi") is not None]
    hourly = [{"ts": h["ts"], "aqi": h["aqi"], "category": h["aqi_category"], "risk": RISK_LABEL.get(h["aqi_category"]),
               "pm25": round1(h.get("pm25")), "pm10": round1(h.get("pm10"))} for h in next24]
    days: dict[str, list] = {}
    for h in future:
        if h.get("aqi") is not None:
            days.setdefault(local_date(h["ts"], offset), []).append(h)
    daily = []
    for day in sorted(days):
        hs = days[day]
        if len(hs) < 6:
            continue
        worst = max(hs, key=lambda h: h["aqi"])
        daily.append({"date": day, "max_aqi": worst["aqi"], "category": worst["aqi_category"], "risk": RISK_LABEL.get(worst["aqi_category"]),
                      "mean_pm25": round1(mean([h.get("pm25") for h in hs])), "hours": len(hs)})
    cleanest = None
    if len(next24) >= 3:
        best = min(range(len(next24) - 2), key=lambda i: mean([next24[j].get("pm25") for j in range(i, i + 3)]) or 1e9)
        cleanest = {"start": next24[best]["ts"], "end": next24[best + 2]["ts"] + 3600 * 1000, "pm25_avg": round1(mean([next24[j].get("pm25") for j in range(best, best + 3)]))}
    worst = max(next24, key=lambda h: h["aqi"]) if next24 else None
    return {"hourly": hourly, "daily": daily, "cleanest_window": cleanest,
            "worst_next24": {"aqi": worst["aqi"], "category": worst["aqi_category"], "ts": worst["ts"]} if worst else None,
            "kind": "forecast", "provider": MODEL_PROVIDER}


def worker_recommendations(category: Optional[str], outdoor_share: Optional[int], cleanest: Optional[dict]) -> list[dict]:
    """Evidence-based, site-level protection measures. No medication or diagnosis advice."""
    r = band_rank(category)
    outdoor = outdoor_share is None or outdoor_share > 0
    recs = [{"id": "privacy", "title": "Keep any symptom reporting voluntary and confidential",
             "action": "Workers can report breathing symptoms to the occupational-health service, not to line managers. VayuHealth stores no individual health data.",
             "source": "ncdc", "min_band": "Good"}]
    if r >= 2:
        recs.append({"id": "inform", "title": "Share today's air forecast with supervisors and workers",
                     "action": "Brief shifts on the forecast and remind people with asthma, heart or lung conditions that they may seek medical advice voluntarily.",
                     "source": "ncdc", "min_band": "Moderate"})
    if r >= 3:
        if outdoor:
            recs.append({"id": "reduce", "title": "Reduce heavy outdoor work and add breaks in cleaner indoor areas",
                         "action": "Shorten the duration and intensity of strenuous outdoor tasks; rotate workers between outdoor and indoor duties.", "source": "niosh", "min_band": "Poor"})
            recs.append({"id": "respirator", "title": "Provide well-fitting particulate respirators for outdoor work",
                         "action": "Offer N95/FFP2-class respirators with fit guidance and training. They filter particles, not gases, and do not replace reducing exposure.",
                         "source": "niosh", "min_band": "Poor"})
        if cleanest:
            recs.append({"id": "timing", "title": "Schedule strenuous tasks in the cleanest forecast window",
                         "action": "The model forecast shows the lowest PM2.5 in the window highlighted on this page; move heavy outdoor tasks there where feasible.",
                         "source": "ncdc", "min_band": "Poor"})
        recs.append({"id": "indoor", "title": "Protect indoor air",
                     "action": "Keep doors and windows closed during peaks, run HEPA air cleaners or high-efficiency HVAC filters, and avoid indoor burning.", "source": "epa", "min_band": "Poor"})
    if r >= 4:
        recs.append({"id": "postpone", "title": "Postpone non-essential outdoor and dust-generating work",
                     "action": "Defer outdoor work that can wait and suppress dust from construction, demolition and material handling.", "source": "caqm", "min_band": "Very Poor"})
    if r >= 5:
        recs.append({"id": "orders", "title": "Follow official orders for Severe air",
                     "action": "Check and comply with local authority restrictions (for example GRAP stages in Delhi NCR); consider suspending non-essential outdoor work.",
                     "source": "caqm", "min_band": "Severe"})
    for rec in recs:
        rec["source_detail"] = SOURCES[rec["source"]]
    return recs


def build_sources(series: dict, station_status: Optional[str] = None, station_count: int = 0) -> list[dict]:
    hrs = series.get("hours") or []
    out = [{"name": MODEL_PROVIDER, "kind": "modelled + forecast", "url": MODEL_URL, "fetched_at": iso_ms(series["fetched_at"]),
            "coverage": f"{iso_ms(hrs[0]['ts'])} – {iso_ms(hrs[-1]['ts'])}" if hrs else None,
            "note": "Model estimate on a ~44 km grid; past hours are model analyses, future hours are model forecasts."},
           {"name": "CPCB National AQI method (computed by VayuHealth)", "kind": "method", "url": SOURCES["cpcb"]["url"],
            "note": "24h averages for PM2.5/PM10/NO2/SO2, 8h for O3/CO; AQI on model data is not an official CPCB reading."}]
    if station_status is not None:
        out.append({"name": "Ground monitoring stations (CPCB feed via data.gov.in, or WAQI relay)", "kind": "observed", "url": "https://aqicn.org/",
                    "status": station_status, "count": station_count})
    return out


def current_summary(series: dict, station: Optional[dict]) -> dict:
    now_ms = int(time.time() * 1000)
    past, _ = split_hours(series.get("hours") or [], now_ms)
    return make_summary(past, station, series.get("raw"))
