"""B2B modules: healthcare business network and corporate industrial air-quality intelligence.

Privacy: no individual employee or patient data is collected. Workplaces store only a worker COUNT and shift times;
healthcare dashboards show environmental data and aggregate platform counters (small counts suppressed)."""

import asyncio
import csv
import io
import os
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator

import analytics
import billing
import stations

HEALTH_TYPES = ("doctor", "dispensary", "clinic", "respiratory_clinic", "hospital")
MIN_COUNT = 5  # k-anonymity threshold for aggregate counters
PHONE_RE = re.compile(r"^\+?[0-9 \-()]{7,20}$")
HM_RE = re.compile(r"^([01][0-9]|2[0-3]):[0-5][0-9]$")


def admin_emails() -> set[str]:
    return {e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()}


def is_admin(email: Optional[str]) -> bool:
    return bool(email) and email.lower() in admin_emails()


def now_iso() -> str:
    return billing.ts(billing.now())


class OrgIn(BaseModel):
    kind: Literal["healthcare", "corporate"]
    org_type: Literal["doctor", "dispensary", "clinic", "respiratory_clinic", "hospital", "company"]
    name: str = Field(..., min_length=2, max_length=120)
    contact_phone: str = Field("", max_length=20)
    city: str = Field("", max_length=80)
    industry: str = Field("", max_length=80)

    @field_validator("name", "city", "industry")
    @classmethod
    def strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("contact_phone")
    @classmethod
    def phone(cls, v: str) -> str:
        v = v.strip()
        if v and not PHONE_RE.match(v):
            raise ValueError("Enter a valid phone number")
        return v


class OrgUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    contact_phone: Optional[str] = Field(None, max_length=20)
    city: Optional[str] = Field(None, max_length=80)
    industry: Optional[str] = Field(None, max_length=80)

    @field_validator("contact_phone")
    @classmethod
    def phone(cls, v):
        if v is not None and v.strip() and not PHONE_RE.match(v.strip()):
            raise ValueError("Enter a valid phone number")
        return v.strip() if v is not None else v


class FacilityIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    facility_type: Literal["doctor", "dispensary", "clinic", "respiratory_clinic", "hospital"]
    specialties: list[str] = Field(default_factory=list, max_length=12)
    address: str = Field(..., min_length=5, max_length=250)
    phone: str = Field(..., max_length=20)
    website: str = Field("", max_length=200)
    hours: str = Field("", max_length=120)
    emergency: bool = False
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    registration_number: str = Field(..., min_length=3, max_length=60)
    registration_authority: str = Field(..., min_length=2, max_length=120)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        if not PHONE_RE.match(v.strip()):
            raise ValueError("Enter a valid phone number")
        return v.strip()

    @field_validator("specialties")
    @classmethod
    def specs(cls, v: list[str]) -> list[str]:
        return [s.strip()[:60] for s in v if s.strip()]


class ShiftIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=40)
    start: str
    end: str
    workers: Optional[int] = Field(None, ge=0, le=100000)

    @field_validator("start", "end")
    @classmethod
    def hm(cls, v: str) -> str:
        if not HM_RE.match(v):
            raise ValueError("Shift times must be HH:MM (24-hour)")
        return v


class WorkplaceIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    address: str = Field("", max_length=250)
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    workers: int = Field(..., ge=0, le=100000)
    outdoor_share: int = Field(30, ge=0, le=100)
    alert_aqi: int = Field(201, ge=51, le=401)
    shifts: list[ShiftIn] = Field(..., min_length=1, max_length=4)


class ReviewIn(BaseModel):
    action: Literal["approve", "reject"]
    note: str = Field("", max_length=300)


class GrantIn(BaseModel):
    billing: Literal["monthly", "annual"]
    periods: int = Field(1, ge=1, le=12)
    note: str = Field("", max_length=300)


def csv_response(rows: list[list], filename: str) -> Response:
    buf = io.StringIO()
    w = csv.writer(buf)
    for r in rows:
        w.writerow(r)
    return Response(content=buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store"})


def iso_ms(ms):
    return analytics.iso_ms(ms) if ms is not None else None


def build_router(require_user, db) -> APIRouter:
    router = APIRouter(prefix="/api/business")
    admin = APIRouter(prefix="/api/admin")

    async def get_org(uid: str) -> Optional[dict]:
        return await db.organizations.find_one({"owner_id": uid}, {"_id": 0})

    async def org_ctx(ctx: dict, kind: Optional[str] = None, active: bool = True) -> tuple[dict, dict]:
        org = await get_org(ctx["user_id"])
        if not org:
            raise HTTPException(404, "Create your business profile first")
        if kind and org["kind"] != kind:
            raise HTTPException(403, f"This dashboard is only for {kind} accounts")
        state = await billing.subscription_state(db, org)
        if active and not billing.is_active(state):
            raise HTTPException(402, "Your subscription is not active. Renew to open this dashboard.")
        return org, state

    async def require_admin(ctx: dict = Depends(require_user)) -> dict:
        if not is_admin(ctx["user"].get("email")):
            raise HTTPException(403, "Admin access only")
        return ctx

    # ------------------------------------------------------------ profile
    @router.get("/me")
    async def me(ctx: dict = Depends(require_user)):
        org = await get_org(ctx["user_id"])
        state = await billing.subscription_state(db, org)
        facility = await db.facilities.find_one({"org_id": org["id"]}, {"_id": 0}) if org else None
        wcount = await db.workplaces.count_documents({"org_id": org["id"]}) if org else 0
        return {"org": org, "subscription": state, "facility": facility, "workplaces": wcount, "is_admin": is_admin(ctx["user"].get("email"))}

    @router.post("/org", status_code=201)
    async def create_org(body: OrgIn, ctx: dict = Depends(require_user)):
        if await get_org(ctx["user_id"]):
            raise HTTPException(409, "You already have a business profile")
        if (body.kind == "corporate") != (body.org_type == "company"):
            raise HTTPException(422, "Organisation type does not match the account kind")
        org = {"id": str(uuid.uuid4()), "owner_id": ctx["user_id"], **body.model_dump(), "created_at": now_iso(), "updated_at": now_iso()}
        await db.organizations.insert_one(dict(org))
        return {"org": org}

    @router.put("/org")
    async def update_org(body: OrgUpdate, ctx: dict = Depends(require_user)):
        org, _ = await org_ctx(ctx, active=False)
        data = {k: v.strip() for k, v in body.model_dump().items() if v is not None}
        if data:
            await db.organizations.update_one({"id": org["id"]}, {"$set": {**data, "updated_at": now_iso()}})
        return {"org": await get_org(ctx["user_id"])}

    @router.get("/facility")
    async def get_facility(ctx: dict = Depends(require_user)):
        org, _ = await org_ctx(ctx, "healthcare", active=False)
        return {"facility": await db.facilities.find_one({"org_id": org["id"]}, {"_id": 0})}

    @router.put("/facility")
    async def put_facility(body: FacilityIn, ctx: dict = Depends(require_user)):
        org, _ = await org_ctx(ctx, "healthcare", active=False)
        plan = billing.plan_for_org(org)
        if body.facility_type not in plan["org_types"]:  # facility type must match the plan that is paid for
            allowed = ", ".join(t.replace("_", " ") for t in plan["org_types"])
            raise HTTPException(422, f"Your {plan['name']} plan covers: {allowed}. For a clinic or hospital, choose the Clinic / Hospital account type.")
        cur = await db.facilities.find_one({"org_id": org["id"]}, {"_id": 0})
        data = body.model_dump()
        key_fields = ("name", "facility_type", "registration_number", "registration_authority", "lat", "lng", "address")
        changed = not cur or any(cur.get(k) != data[k] for k in key_fields)
        verification = {"status": "pending", "submitted_at": now_iso(), "reviewed_at": None, "note": ""} if changed else cur["verification"]
        doc = {**data, "org_id": org["id"], "verification": verification, "updated_at": now_iso()}
        await db.facilities.update_one({"org_id": org["id"]}, {"$set": doc, "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": now_iso()}}, upsert=True)
        return {"facility": await db.facilities.find_one({"org_id": org["id"]}, {"_id": 0}), "reverification": changed}

    # ------------------------------------------------------------ healthcare dashboard
    async def healthcare_data(org: dict, state: dict) -> dict:
        fac = await db.facilities.find_one({"org_id": org["id"]}, {"_id": 0})
        if not fac:
            raise HTTPException(409, "Add your facility details and location first")
        lat, lng, radius = fac["lat"], fac["lng"], state["limits"]["service_radius_km"]
        series, st, cells, best = await asyncio.gather(
            analytics.fetch_series(lat, lng), analytics.nearby_station_readings(db, lat, lng, radius),
            analytics.model_cells(lat, lng, radius), stations.best_station_near(db, lat, lng, radius_km=min(25, radius), refresh=False))
        now_ms = int(time.time() * 1000)
        hours = series["hours"]
        daily = analytics.daily_stats(hours, series["offset"], now_ms)
        since = (datetime.now(timezone.utc) - timedelta(days=30)).strftime("%Y-%m-%d")
        stats = await db.facility_stats.find({"facility_id": fac["id"], "date": {"$gte": since}}, {"_id": 0, "facility_id": 0}).sort("date", 1).to_list(40)
        d = radius / 111 + 0.05
        searches = await db.care_search_stats.find({"lat": {"$gte": lat - d, "$lte": lat + d}, "lng": {"$gte": lng - d * 1.3, "$lte": lng + d * 1.3},
                                                    "date": {"$gte": since}}, {"_id": 0}).to_list(2000)
        by_day: dict[str, int] = {}
        for s in searches:
            by_day[s["date"]] = by_day.get(s["date"], 0) + s.get("count", 0)
        total = sum(by_day.values())
        listed = fac["verification"]["status"] == "verified" and billing.is_active(state)
        return {
            "generated_at": now_iso(), "facility": fac, "area": {"lat": lat, "lng": lng, "radius_km": radius},
            "summary": analytics.current_summary(series, best) if series["status"] == "ok" else {"aqi": None, "reason": "Model data unavailable"},
            "stations": st, "model_cells": cells,
            "trends": {"daily": [x for x in daily if x["kind"] == "past"][-30:] + [x for x in daily if x["kind"] != "past"],
                       "hourly": analytics.hourly_window(hours, now_ms), "diurnal": analytics.diurnal_pattern(hours, series["offset"], now_ms),
                       "status": series["status"], "timezone": series.get("timezone")},
            "demand": analytics.demand_indicator(daily),
            "visibility": {"listed": listed, "verification": fac["verification"], "days": stats,
                           "totals": {k: sum(x.get(k, 0) for x in stats) for k in ("impressions", "directions", "call")}},
            "area_interest": {"total": total if total >= MIN_COUNT else None, "suppressed": 0 < total < MIN_COUNT,
                              "days": [{"date": k, "count": v if v >= MIN_COUNT else None} for k, v in sorted(by_day.items())],
                              "label": f"Nearby-care searches by VayuHealth users in your area (aggregated, anonymous; counts under {MIN_COUNT} hidden)"},
            "sources": analytics.build_sources(series, st["status"], len(st["stations"])) + [
                {"name": "OpenStreetMap / VayuHealth listings", "kind": "directory", "note": "Visibility counts are VayuHealth platform counters, not patient numbers."}],
            "evidence_sources": {k: analytics.SOURCES[k] for k in ("who_aqg", "cpcb")},
        }

    @router.get("/healthcare/insights")
    async def healthcare_insights(ctx: dict = Depends(require_user)):
        org, state = await org_ctx(ctx, "healthcare")
        return await healthcare_data(org, state)

    @router.get("/healthcare/report.csv")
    async def healthcare_report(ctx: dict = Depends(require_user)):
        org, state = await org_ctx(ctx, "healthcare")
        d = await healthcare_data(org, state)
        rows = [["VayuHealth service-area air quality report"], ["Organisation", org["name"]], ["Facility", d["facility"]["name"]],
                ["Area", f"{d['area']['lat']:.4f},{d['area']['lng']:.4f} radius {d['area']['radius_km']} km"], ["Generated (UTC)", d["generated_at"]],
                ["Note", "Modelled values are Open-Meteo CAMS estimates (~44 km grid); AQI computed with the CPCB NAQI method and not official. Demand indicator is relative, NOT a patient count."], [],
                ["Daily", "date", "kind", "pm25_avg_ugm3", "pm10_avg_ugm3", "aqi_cpcb_method", "category", "demand_index", "demand_level"]]
        dem = {x["date"]: x for x in d["demand"].get("days", [])}
        for x in d["trends"]["daily"]:
            rows.append(["", x["date"], "forecast (modelled)" if x["kind"] == "forecast" else "modelled", x["pm25"], x["pm10"], x["aqi"], x["category"],
                         (dem.get(x["date"]) or {}).get("index"), (dem.get(x["date"]) or {}).get("level")])
        rows += [[], ["Stations (observed)", "name", "distance_km", "aqi", "category", "provisional", "pm25", "pm10", "observed_at", "provider"]]
        for s in d["stations"]["stations"]:
            rows.append(["", s["name"], s["distance_km"], s["aqi"], s["category"], s["provisional"], s["pm25"], s["pm10"], s["observed_at"], s["provider"]])
        rows += [[], ["Sources"]] + [["", s["name"], s.get("kind"), s.get("fetched_at") or "", s.get("note") or ""] for s in d["sources"]]
        return csv_response(rows, f"vayuhealth-area-report-{d['generated_at'][:10]}.csv")

    # ------------------------------------------------------------ corporate: workplaces
    async def get_workplace(org: dict, wid: str) -> dict:
        wp = await db.workplaces.find_one({"id": wid, "org_id": org["id"]}, {"_id": 0})
        if not wp:
            raise HTTPException(404, "Workplace not found")
        return wp

    async def check_limits(org: dict, state: dict, workers: int, exclude: Optional[str] = None) -> None:
        limits = billing.plan_for_org(org)["limits"]
        others = await db.workplaces.find({"org_id": org["id"], "id": {"$ne": exclude}}, {"_id": 0, "workers": 1}).to_list(100)
        if exclude is None and len(others) >= limits["workplaces"]:
            raise HTTPException(409, f"Your plan covers up to {limits['workplaces']} workplaces")
        if sum(o["workers"] for o in others) + workers > limits["workers"]:
            raise HTTPException(409, f"Your plan covers up to {limits['workers']} workers in total")

    def shift_docs(shifts: list[ShiftIn]) -> list[dict]:
        return [{"id": f"s{i + 1}", **s.model_dump()} for i, s in enumerate(shifts)]

    @router.get("/workplaces")
    async def list_workplaces(ctx: dict = Depends(require_user)):
        org, state = await org_ctx(ctx, "corporate", active=False)
        wps = await db.workplaces.find({"org_id": org["id"]}, {"_id": 0}).sort("created_at", 1).to_list(100)
        if billing.is_active(state) and wps:
            series = await asyncio.gather(*(analytics.fetch_series(w["lat"], w["lng"]) for w in wps))
            bests = await asyncio.gather(*(stations.best_station_near(db, w["lat"], w["lng"], refresh=False) for w in wps))
            for w, s, b in zip(wps, series, bests):
                w["summary"] = analytics.current_summary(s, b) if s["status"] == "ok" else {"aqi": None}
        return {"workplaces": wps, "limits": billing.plan_for_org(org)["limits"], "subscription": state}

    @router.post("/workplaces", status_code=201)
    async def create_workplace(body: WorkplaceIn, ctx: dict = Depends(require_user)):
        org, state = await org_ctx(ctx, "corporate", active=False)
        await check_limits(org, state, body.workers)
        wp = {"id": str(uuid.uuid4()), "org_id": org["id"], **body.model_dump(exclude={"shifts"}), "shifts": shift_docs(body.shifts),
              "created_at": now_iso(), "updated_at": now_iso()}
        await db.workplaces.insert_one(dict(wp))
        return {"workplace": wp}

    @router.put("/workplaces/{wid}")
    async def update_workplace(wid: str, body: WorkplaceIn, ctx: dict = Depends(require_user)):
        org, state = await org_ctx(ctx, "corporate", active=False)
        await get_workplace(org, wid)
        await check_limits(org, state, body.workers, exclude=wid)
        await db.workplaces.update_one({"id": wid}, {"$set": {**body.model_dump(exclude={"shifts"}), "shifts": shift_docs(body.shifts), "updated_at": now_iso()}})
        return {"workplace": await get_workplace(org, wid)}

    @router.delete("/workplaces/{wid}")
    async def delete_workplace(wid: str, ctx: dict = Depends(require_user)):
        org, _ = await org_ctx(ctx, "corporate", active=False)
        await get_workplace(org, wid)
        await db.workplaces.delete_one({"id": wid, "org_id": org["id"]})  # explicit owner action, own workplace only
        return {"ok": True}

    async def workplace_data(wp: dict) -> dict:
        series, best = await asyncio.gather(analytics.fetch_series(wp["lat"], wp["lng"]), stations.best_station_near(db, wp["lat"], wp["lng"], refresh=False))
        now_ms = int(time.time() * 1000)
        hours, off = series["hours"], series["offset"]
        summary = analytics.current_summary(series, best) if series["status"] == "ok" else {"aqi": None, "category": None, "reason": "Model data unavailable"}
        daily = analytics.daily_stats(hours, off, now_ms)
        risk = analytics.risk_forecast(hours, now_ms, off)
        worst = (risk.get("worst_next24") or {}).get("category")
        cat = max([c for c in (summary.get("category"), worst) if c], key=analytics.band_rank, default=None)
        past = [x for x in daily if x["kind"] == "past"][-30:]
        band_days: dict[str, int] = {}
        for x in past:
            if x["category"]:
                band_days[x["category"]] = band_days.get(x["category"], 0) + 1
        return {"generated_at": now_iso(), "workplace": wp, "summary": summary, "risk": risk,
                "shifts": analytics.shift_exposure(hours, wp["shifts"], off, now_ms),
                "recommendations": {"based_on": cat, "items": analytics.worker_recommendations(cat, wp.get("outdoor_share"), risk.get("cleanest_window"))},
                "trends": {"daily": past + [x for x in daily if x["kind"] != "past"], "hourly": analytics.hourly_window(hours, now_ms, 48, 120),
                           "diurnal": analytics.diurnal_pattern(hours, off, now_ms), "band_days": band_days, "status": series["status"], "timezone": series.get("timezone")},
                "sources": analytics.build_sources(series, "ok" if best else "none_nearby", 1 if best else 0),
                "privacy": "Site-level environmental data only. VayuHealth stores the worker count and shift times you enter; no names, IDs or health data of employees."}

    @router.get("/workplaces/{wid}/insights")
    async def workplace_insights(wid: str, ctx: dict = Depends(require_user)):
        org, _ = await org_ctx(ctx, "corporate")
        return await workplace_data(await get_workplace(org, wid))

    @router.get("/workplaces/{wid}/report.csv")
    async def workplace_report(wid: str, ctx: dict = Depends(require_user)):
        org, _ = await org_ctx(ctx, "corporate")
        d = await workplace_data(await get_workplace(org, wid))
        return csv_response(workplace_rows(org, d), f"vayuhealth-{re.sub('[^a-z0-9]+', '-', d['workplace']['name'].lower())}-{d['generated_at'][:10]}.csv")

    def workplace_rows(org: dict, d: dict) -> list[list]:
        wp, s = d["workplace"], d["summary"]
        rows = [["VayuHealth workplace air quality & exposure report"], ["Company", org["name"]], ["Workplace", wp["name"], wp.get("address", "")],
                ["Location", f"{wp['lat']:.4f},{wp['lng']:.4f}"], ["Workers (count only)", wp["workers"]], ["Generated (UTC)", d["generated_at"]],
                ["Current AQI", s.get("aqi"), s.get("category"), s.get("kind"), s.get("provider"), s.get("timestamp")], ["Privacy", d["privacy"]], [],
                ["Shift exposure", "date", "shift", "start", "end", "kind", "hours", "pm25_avg_ugm3", "pm10_avg_ugm3", "max_aqi", "hours_poor_or_worse", "worker_hours_poor_or_worse"]]
        for x in d["shifts"]:
            rows.append(["", x["date"], x["shift"], x["start"], x["end"], x["kind"], x["hours"], x["pm25_avg"], x["pm10_avg"], x["max_aqi"], x["hours_poor_or_worse"], x["worker_hours_poor_or_worse"]])
        rows += [[], ["Daily", "date", "kind", "pm25_avg_ugm3", "pm10_avg_ugm3", "aqi_cpcb_method", "category"]]
        for x in d["trends"]["daily"]:
            rows.append(["", x["date"], "forecast (modelled)" if x["kind"] == "forecast" else "modelled", x["pm25"], x["pm10"], x["aqi"], x["category"]])
        rows += [[], ["Risk forecast (next 24 h)", "time_utc", "aqi", "category", "risk", "pm25", "pm10"]]
        for x in d["risk"]["hourly"]:
            rows.append(["", iso_ms(x["ts"]), x["aqi"], x["category"], x["risk"], x["pm25"], x["pm10"]])
        rows += [[], ["Recommendations", "title", "action", "source"]]
        for r in d["recommendations"]["items"]:
            rows.append(["", r["title"], r["action"], f"{r['source_detail']['org']} – {r['source_detail']['url']}"])
        rows += [[], ["Sources"]] + [["", x["name"], x.get("kind"), x.get("fetched_at") or "", x.get("note") or ""] for x in d["sources"]]
        return rows

    @router.get("/company/report.csv")
    async def company_report(ctx: dict = Depends(require_user)):
        org, _ = await org_ctx(ctx, "corporate")
        wps = await db.workplaces.find({"org_id": org["id"]}, {"_id": 0}).to_list(100)
        if not wps:
            raise HTTPException(409, "Add a workplace first")
        datas = await asyncio.gather(*(workplace_data(w) for w in wps))
        rows = [["VayuHealth company air quality summary"], ["Company", org["name"]], ["Generated (UTC)", now_iso()],
                ["Note", "Modelled values: Open-Meteo CAMS; AQI via CPCB NAQI method (not official unless kind=observed). Aggregated site data only."], [],
                ["Workplace", "workers", "current_aqi", "category", "kind", "worst_next24_aqi", "worst_next24_category", "past7d_shift_hours_poor_or_worse", "past7d_worker_hours_poor_or_worse", "30d_days_poor_or_worse"]]
        for d in datas:
            past = [x for x in d["shifts"] if x["kind"] == "past"]
            w24 = d["risk"].get("worst_next24") or {}
            bad_days = sum(v for k, v in d["trends"]["band_days"].items() if analytics.band_rank(k) >= 3)
            rows.append([d["workplace"]["name"], d["workplace"]["workers"], d["summary"].get("aqi"), d["summary"].get("category"), d["summary"].get("kind"),
                         w24.get("aqi"), w24.get("category"), sum(x["hours_poor_or_worse"] for x in past),
                         sum(x["worker_hours_poor_or_worse"] or 0 for x in past), bad_days])
        for d in datas:
            rows += [[], [f"--- {d['workplace']['name']} ---"]] + workplace_rows(org, d)
        return csv_response(rows, f"vayuhealth-company-report-{now_iso()[:10]}.csv")

    # ------------------------------------------------------------ alerts (bell)
    @router.get("/alerts")
    async def alerts(ctx: dict = Depends(require_user)):
        org = await get_org(ctx["user_id"])
        if not org:
            return {"items": []}
        state = await billing.subscription_state(db, org)
        items = []
        if state["status"] == "expiring":
            items.append({"key": f"sub:expiring:{state['ends_at'][:10]}", "level": "warn", "title": "Your VayuHealth business plan expires soon",
                          "body": f"{state['plan_name']} ends on {state['ends_at'][:10]} ({state['days_left']:.0f} days left). Renew to keep your dashboard{' and listing' if org['kind'] == 'healthcare' else ''} active.",
                          "source": "live", "link": "/dashboard/business"})
        elif state["status"] == "expired":
            items.append({"key": f"sub:expired:{state['ends_at'][:10]}", "level": "high", "title": "Your VayuHealth business plan has expired",
                          "body": "Renew to reopen your business dashboard.", "source": "live", "link": "/dashboard/business"})
        if org["kind"] != "corporate" or not billing.is_active(state):
            return {"items": items}
        wps = await db.workplaces.find({"org_id": org["id"]}, {"_id": 0}).to_list(100)
        now_ms = int(time.time() * 1000)
        for w in wps:
            series, best = await asyncio.gather(analytics.fetch_series(w["lat"], w["lng"]), stations.best_station_near(db, w["lat"], w["lng"], refresh=False))
            if series["status"] != "ok":
                continue
            s = analytics.current_summary(series, best)
            if s.get("aqi") is not None and s["aqi"] >= w["alert_aqi"]:
                items.append({"key": f"wp:{w['id']}:now:{s['category']}:{s['timestamp'][:13]}", "level": "high",
                              "title": f"{w['name']}: AQI {s['aqi']} ({s['category']}) now",
                              "body": f"Above your alert level of {w['alert_aqi']}. {'Observed station AQI' if s['kind'] == 'observed' else 'Modelled AQI (CPCB method, not official)'}. Review worker protection steps.",
                              "source": "live", "link": "/dashboard/business", "workplace_id": w["id"]})
            sh = [x for x in analytics.shift_exposure(series["hours"], w["shifts"], series["offset"], now_ms, 0, 1) if x["kind"] == "forecast"]
            hits = [x for x in sh if (x["max_aqi"] or 0) >= w["alert_aqi"]]
            if hits:
                x = hits[0]
                items.append({"key": f"wp:{w['id']}:fc:{x['date']}:{x['shift_id']}", "level": "warn",
                              "title": f"{w['name']}: {x['shift']} shift on {x['date']} forecast AQI up to {x['max_aqi']}",
                              "body": f"Model forecast (Open-Meteo CAMS) exceeds your alert level of {w['alert_aqi']} during {x['start']}–{x['end']}. Plan protective measures.",
                              "source": "live", "link": "/dashboard/business", "workplace_id": w["id"]})
        return {"items": items}

    # ------------------------------------------------------------ admin
    @admin.get("/facilities")
    async def admin_facilities(status: str = "pending", _: dict = Depends(require_admin)):
        flt = {} if status == "all" else {"verification.status": status}
        facs = await db.facilities.find(flt, {"_id": 0}).sort("updated_at", -1).to_list(500)
        for f in facs:
            org = await db.organizations.find_one({"id": f["org_id"]}, {"_id": 0})
            owner = await db.users.find_one({"id": org["owner_id"]}, {"_id": 0, "email": 1, "full_name": 1}) if org else None
            f["org"] = {"name": org["name"], "org_type": org["org_type"], "plan": billing.plan_for_org(org)["name"]} if org else None
            f["owner"] = owner
        return {"facilities": facs}

    @admin.post("/facilities/{fid}/review")
    async def admin_review(fid: str, body: ReviewIn, ctx: dict = Depends(require_admin)):
        res = await db.facilities.update_one({"id": fid}, {"$set": {"verification.status": "verified" if body.action == "approve" else "rejected",
                                                                     "verification.reviewed_at": now_iso(), "verification.note": body.note,
                                                                     "verification.reviewed_by": ctx["user"]["email"]}})
        if not res.matched_count:
            raise HTTPException(404, "Facility not found")
        return {"facility": await db.facilities.find_one({"id": fid}, {"_id": 0})}

    @admin.get("/organizations")
    async def admin_orgs(_: dict = Depends(require_admin)):
        orgs = await db.organizations.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
        for o in orgs:
            o["subscription"] = await billing.subscription_state(db, o)
            owner = await db.users.find_one({"id": o["owner_id"]}, {"_id": 0, "email": 1, "full_name": 1})
            o["owner"] = owner
        return {"organizations": orgs}

    @admin.post("/organizations/{oid}/grant")
    async def admin_grant(oid: str, body: GrantIn, ctx: dict = Depends(require_admin)):
        org = await db.organizations.find_one({"id": oid}, {"_id": 0})
        if not org:
            raise HTTPException(404, "Organisation not found")
        plan = billing.plan_for_org(org)
        for _ in range(body.periods):
            await billing.add_period(db, oid, plan["id"], body.billing, "admin", 0, "admin", note=body.note or "Activated by admin (offline payment or complimentary)",
                                     granted_by=ctx["user"]["email"])
        return {"subscription": await billing.subscription_state(db, org)}

    @admin.post("/organizations/{oid}/revoke")
    async def admin_revoke(oid: str, ctx: dict = Depends(require_admin)):
        org = await db.organizations.find_one({"id": oid}, {"_id": 0})
        if not org:
            raise HTTPException(404, "Organisation not found")
        await db.subscriptions.update_many({"org_id": oid, "status": {"$ne": "cancelled"}, "period_end": {"$gt": now_iso()}},
                                           {"$set": {"status": "cancelled", "cancelled_at": now_iso(), "cancelled_by": ctx["user"]["email"]}})
        return {"subscription": await billing.subscription_state(db, org)}

    return router, admin, get_org
