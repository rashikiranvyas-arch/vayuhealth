"""Unit tests for business analytics and billing logic (no network)."""
import base64
import hashlib
import hmac
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")

import analytics  # noqa: E402
import billing  # noqa: E402
import care  # noqa: E402

H = 3600 * 1000
NOW = 1_800_000_000_000 - (1_800_000_000_000 % H)  # on an hour boundary


def hours(n_back=40 * 24, n_fwd=5 * 24, pm=80.0, fwd_pm=None):
    out = []
    for i in range(-n_back, n_fwd):
        v = pm if i <= 0 or fwd_pm is None else fwd_pm
        out.append({"ts": NOW + i * H, "pm25": v, "pm10": v * 1.6, "aqi": 150 if v < 90 else 320,
                    "aqi_category": "Moderate" if v < 90 else "Very Poor"})
    return out


def test_price_launch_then_standard():
    p = billing.PLANS["doctor"]
    assert billing.price_for(p, "monthly", 0) == (29900, "launch")
    assert billing.price_for(p, "monthly", 2) == (29900, "launch")
    assert billing.price_for(p, "monthly", 3) == (49900, "standard")
    assert billing.price_for(p, "annual", 0) == (499000, "standard")
    assert billing.PLANS["clinic"]["launch_monthly"] == 199900 and billing.PLANS["clinic"]["monthly"] == 299900
    assert billing.PLANS["corporate"]["launch_monthly"] == 499900 and billing.PLANS["corporate"]["monthly"] == 999900
    for plan in billing.PLANS.values():
        assert plan["annual"] == plan["monthly"] * 10  # 2 months free


def test_org_type_plan_mapping():
    assert billing.plan_for_org({"org_type": "dispensary"})["id"] == "doctor"
    assert billing.plan_for_org({"org_type": "hospital"})["id"] == "clinic"
    assert billing.plan_for_org({"org_type": "company"})["id"] == "corporate"


def test_ts_fixed_width_sortable():
    a = billing.ts(billing.now())
    assert len(a) == 25 and a.endswith("+00:00")


def test_razorpay_signature(monkeypatch):
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_x")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "secret123")
    sig = hmac.new(b"secret123", b"order_1|pay_1", hashlib.sha256).hexdigest()
    assert billing.razorpay_signature_ok("order_1", "pay_1", sig)
    assert not billing.razorpay_signature_ok("order_1", "pay_2", sig)


def test_cashfree_webhook_signature(monkeypatch):
    monkeypatch.setenv("CASHFREE_CLIENT_SECRET", "cfsecret")
    raw, stamp = b'{"data":{"order":{"order_id":"vh_1"}}}', "1700000000000"
    sig = base64.b64encode(hmac.new(b"cfsecret", stamp.encode() + raw, hashlib.sha256).digest()).decode()
    assert billing.cashfree_webhook_ok(raw, stamp, sig)
    assert not billing.cashfree_webhook_ok(raw + b" ", stamp, sig)


def test_daily_stats_kinds_and_threshold():
    d = analytics.daily_stats(hours(), 19800, NOW)
    kinds = {x["kind"] for x in d}
    assert kinds <= {"past", "mixed", "forecast"} and "past" in kinds and "forecast" in kinds
    assert all(x["hours"] >= 16 for x in d)


def test_demand_indicator_is_relative_and_labelled():
    d = analytics.daily_stats(hours(fwd_pm=160.0), 19800, NOW)
    dem = analytics.demand_indicator(d)
    assert dem["status"] == "ok" and dem["baseline_pm25"] == 80.0
    assert "NOT a count" in dem["label"]
    fc = [x for x in dem["days"] if x["kind"] == "forecast"]
    assert fc and all(x["index"] == 200 and x["level"] == "High" for x in fc)
    assert all("patients" not in k for x in dem["days"] for k in x)


def test_demand_insufficient_history():
    assert analytics.demand_indicator([])["status"] == "insufficient_data"


def test_demand_level_rules():
    assert analytics.demand_level("Good", 1.0) == "Low"
    assert analytics.demand_level("Moderate", 1.3) == "Elevated"
    assert analytics.demand_level("Poor", 1.0) == "Elevated"
    assert analytics.demand_level("Very Poor", 0.8) == "High"
    assert analytics.demand_level(None, 1.0) == "Unknown"


def test_shift_window_overnight():
    s, e = analytics.shift_window_ms("2026-12-06", "22:00", "06:00", 19800)
    assert e - s == 8 * H


def test_shift_exposure_aggregates_and_worker_hours():
    rows = analytics.shift_exposure(hours(pm=200.0), [{"id": "s1", "name": "Day", "start": "06:00", "end": "14:00", "workers": 10}], 19800, NOW)
    past = [r for r in rows if r["kind"] == "past"]
    assert past and past[0]["hours"] == 8 and past[0]["hours_poor_or_worse"] == 8 and past[0]["worker_hours_poor_or_worse"] == 80
    assert any(r["kind"] == "forecast" for r in rows)
    assert all("name" not in r or r["name"] for r in rows)


def test_risk_forecast_only_future_hours():
    r = analytics.risk_forecast(hours(), NOW, 19800)
    assert r["hourly"] and all(h["ts"] > NOW for h in r["hourly"]) and len(r["hourly"]) <= 24
    assert r["kind"] == "forecast" and r["cleanest_window"]


def test_recommendations_scale_with_band_and_cite_sources():
    low = analytics.worker_recommendations("Good", 30, None)
    high = analytics.worker_recommendations("Severe", 30, {"start": 0})
    assert [r["id"] for r in low] == ["privacy"]
    ids = {r["id"] for r in high}
    assert {"respirator", "reduce", "postpone", "orders", "indoor", "timing"} <= ids
    assert all(r["source_detail"]["url"].startswith("https://") for r in high)
    indoor_only = {r["id"] for r in analytics.worker_recommendations("Poor", 0, None)}
    assert "respirator" not in indoor_only and "indoor" in indoor_only


def test_osm_parse_and_priority():
    els = [{"type": "node", "id": 1, "lat": 28.61, "lon": 77.20, "tags": {"amenity": "clinic", "name": "City Chest Clinic"}},
           {"type": "node", "id": 2, "lat": 28.612, "lon": 77.201, "tags": {"amenity": "hospital", "name": "Netra Eye Hospital"}},
           {"type": "way", "id": 3, "center": {"lat": 28.62, "lon": 77.21}, "tags": {"amenity": "hospital", "name": "General Hospital", "emergency": "yes"}},
           {"type": "node", "id": 4, "lat": 28.6, "lon": 77.2, "tags": {"amenity": "doctors"}}]
    out = sorted(care.parse_osm(els, 28.61, 77.20), key=care.priority)
    assert [o["name"] for o in out] == ["City Chest Clinic", "General Hospital", "Netra Eye Hospital"]
    assert out[0]["type"] == "respiratory_clinic" and not out[0]["verified"] and "not verified" in out[0]["source"]
    assert out[0]["directions_url"].startswith("https://www.google.com/maps/dir/")
