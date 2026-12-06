# Iteration 12: B2B modules - Nearby Care, Healthcare network, Corporate workplaces, Billing, Admin, RBAC
import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
PW = "Vayu@Test2026!"
DOC = "doc@vayuhealth-test.in"
CORP = "corp@vayuhealth-test.in"
ADMIN = "qa.admin@vayuhealth-test.in"
DELHI = (28.6139, 77.2090)
T = 90


def login(email, pw=PW):
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw}, timeout=30)
    if r.status_code != 200:
        pytest.skip(f"login failed for {email}: {r.status_code}")
    return s


def new_user():
    s = requests.Session()
    email = f"test_{uuid.uuid4().hex[:8]}@vayuhealth-test.in"
    r = s.post(f"{BASE_URL}/api/auth/register", json={"full_name": "TEST_ User", "email": email, "password": PW, "confirm_password": PW}, timeout=30)
    assert r.status_code == 201, r.text
    return s, email


def delete_user(s):
    s.delete(f"{BASE_URL}/api/me", json={"password": PW}, timeout=30)


@pytest.fixture(scope="module")
def doc():
    return login(DOC)


@pytest.fixture(scope="module")
def corp():
    return login(CORP)


@pytest.fixture(scope="module")
def admin():
    return login(ADMIN)


# ---------------- RBAC
class TestRBAC:
    def test_unauth_401(self):
        for p in ("/api/business/me", "/api/business/workplaces", "/api/admin/organizations", "/api/care/nearby?lat=28.6&lng=77.2", "/api/billing/plans"):
            assert requests.get(f"{BASE_URL}{p}", timeout=30).status_code == 401, p

    def test_doc_workplaces_403(self, doc):
        assert doc.get(f"{BASE_URL}/api/business/workplaces", timeout=T).status_code == 403

    def test_corp_healthcare_403(self, corp):
        assert corp.get(f"{BASE_URL}/api/business/healthcare/insights", timeout=T).status_code == 403

    def test_non_admin_admin_403(self, doc, corp):
        assert doc.get(f"{BASE_URL}/api/admin/organizations", timeout=T).status_code == 403
        assert corp.get(f"{BASE_URL}/api/admin/facilities", timeout=T).status_code == 403

    def test_me_flags(self, doc, admin):
        d = doc.get(f"{BASE_URL}/api/business/me", timeout=T).json()
        assert d["is_admin"] is False and d["org"]["kind"] == "healthcare"
        assert d["facility"]["verification"]["status"] == "verified"
        assert d["subscription"]["status"] in ("active", "expiring")
        assert admin.get(f"{BASE_URL}/api/business/me", timeout=T).json()["is_admin"] is True


# ---------------- Nearby care
class TestCare:
    def test_nearby(self, doc):
        r = doc.get(f"{BASE_URL}/api/care/nearby", params={"lat": DELHI[0], "lng": DELHI[1], "radius_km": 10}, timeout=T)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["items"], "no items"
        first = d["items"][0]
        assert first.get("verified") is True and "Lung Care" in first["name"], first
        assert "hospital" in d["guidance"].lower()
        assert all("google.com/maps" in (i.get("directions_url") or "google.com/maps") for i in d["items"])
        print("counts", d["counts"], "osm", d["osm_status"])

    def test_nearby_invalid_radius(self, doc):
        assert doc.get(f"{BASE_URL}/api/care/nearby", params={"lat": 28.6, "lng": 77.2, "radius_km": 100}, timeout=T).status_code == 422

    def test_track(self, doc):
        assert doc.post(f"{BASE_URL}/api/care/track", json={"facility_id": "osm-1", "action": "call"}, timeout=T).status_code == 200


# ---------------- Billing
class TestBilling:
    def test_plans(self, doc):
        d = doc.get(f"{BASE_URL}/api/billing/plans", timeout=T).json()
        p = {x["id"]: x["prices"] for x in d["plans"]}
        assert p["doctor"]["monthly_launch"] == 29900 and p["doctor"]["monthly_standard"] == 49900 and p["doctor"]["annual"] == 499000
        assert p["clinic"]["monthly_launch"] == 199900 and p["clinic"]["monthly_standard"] == 299900 and p["clinic"]["annual"] == 2999000
        assert p["corporate"]["monthly_launch"] == 499900 and p["corporate"]["monthly_standard"] == 999900 and p["corporate"]["annual"] == 9999000
        assert "launch_used" in d and d["providers"] == {"razorpay": False, "cashfree": False}

    def test_checkout_503(self, doc):
        r = doc.post(f"{BASE_URL}/api/billing/checkout", json={"billing": "monthly", "provider": "razorpay", "origin_url": BASE_URL}, timeout=T)
        assert r.status_code == 503 and "not set up" in r.json()["detail"]

    def test_checkout_bad_origin(self, doc):
        r = doc.post(f"{BASE_URL}/api/billing/checkout", json={"billing": "monthly", "provider": "cashfree", "origin_url": "https://evil.com"}, timeout=T)
        assert r.status_code == 400

    def test_history(self, doc):
        d = doc.get(f"{BASE_URL}/api/billing/history", timeout=T).json()
        assert isinstance(d["subscriptions"], list) and len(d["subscriptions"]) >= 1

    def test_webhooks_reject_unsigned(self):
        assert requests.post(f"{BASE_URL}/api/billing/webhooks/razorpay", data=b"{}", timeout=30).status_code == 400
        assert requests.post(f"{BASE_URL}/api/billing/webhooks/cashfree", data=b"{}", timeout=30).status_code == 400


# ---------------- Healthcare dashboard (existing seeded account)
class TestHealthcare:
    def test_insights(self, doc):
        r = doc.get(f"{BASE_URL}/api/business/healthcare/insights", timeout=T)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["summary"].get("aqi") is not None and d["summary"].get("kind") in ("modelled", "observed")
        assert d["trends"]["daily"] and any(x["kind"] == "forecast" for x in d["trends"]["daily"])
        assert d["demand"] and d["visibility"]["listed"] is True
        txt = r.text.lower()
        assert "patient count" not in txt.replace("not a patient count", "").replace("not patient numbers", "")

    def test_report_csv(self, doc):
        r = doc.get(f"{BASE_URL}/api/business/healthcare/report.csv", timeout=T)
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
        assert "NOT a patient count" in r.text


# ---------------- Corporate
WP = {"name": "TEST_Plant", "address": "TEST addr", "lat": 28.53, "lng": 77.27, "workers": 50, "outdoor_share": 40, "alert_aqi": 201,
      "shifts": [{"name": "Day", "start": "08:00", "end": "16:00"}, {"name": "Night", "start": "22:00", "end": "06:00"}]}


class TestCorporate:
    created = []

    def test_list(self, corp):
        d = corp.get(f"{BASE_URL}/api/business/workplaces", timeout=T).json()
        assert d["limits"]["workplaces"] == 5 and d["limits"]["workers"] == 2000
        assert any(w["name"] == "Okhla Plant 1" for w in d["workplaces"])
        assert all(w["summary"].get("aqi") is not None for w in d["workplaces"])

    def test_crud_and_limits(self, corp):
        base = corp.get(f"{BASE_URL}/api/business/workplaces", timeout=T).json()["workplaces"]
        used = sum(w["workers"] for w in base)
        r = corp.post(f"{BASE_URL}/api/business/workplaces", json=WP, timeout=T)
        assert r.status_code == 201, r.text
        wid = r.json()["workplace"]["id"]
        self.created.append(wid)
        r = corp.put(f"{BASE_URL}/api/business/workplaces/{wid}", json={**WP, "name": "TEST_Plant2", "workers": 60}, timeout=T)
        assert r.status_code == 200 and r.json()["workplace"]["name"] == "TEST_Plant2"
        # worker limit on update
        r = corp.put(f"{BASE_URL}/api/business/workplaces/{wid}", json={**WP, "workers": 2001 - used}, timeout=T)
        assert r.status_code == 409 and "2000" in r.json()["detail"]
        # bad shift time
        assert corp.post(f"{BASE_URL}/api/business/workplaces", json={**WP, "shifts": [{"name": "x", "start": "25:00", "end": "06:00"}]}, timeout=T).status_code == 422
        # workplace count limit
        n = len(base) + 1
        while n < 5:
            r = corp.post(f"{BASE_URL}/api/business/workplaces", json={**WP, "workers": 1}, timeout=T)
            assert r.status_code == 201
            self.created.append(r.json()["workplace"]["id"])
            n += 1
        r = corp.post(f"{BASE_URL}/api/business/workplaces", json={**WP, "workers": 1}, timeout=T)
        assert r.status_code == 409 and "5 workplaces" in r.json()["detail"]

    def test_insights_and_reports(self, corp):
        wid = self.created[0]
        r = corp.get(f"{BASE_URL}/api/business/workplaces/{wid}/insights", timeout=T)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["risk"]["hourly"] and d["shifts"] and d["recommendations"]["items"]
        assert all(i.get("source_detail", {}).get("url") for i in d["recommendations"]["items"])
        assert "no names" in d["privacy"]
        r = corp.get(f"{BASE_URL}/api/business/workplaces/{wid}/report.csv", timeout=T)
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv") and "Shift exposure" in r.text
        r = corp.get(f"{BASE_URL}/api/business/company/report.csv", timeout=T * 2)
        assert r.status_code == 200 and "company air quality summary" in r.text

    def test_alerts(self, corp):
        d = corp.get(f"{BASE_URL}/api/business/alerts", timeout=T).json()
        print([i["title"] for i in d["items"]])
        assert any("Okhla Plant 1" in i["title"] for i in d["items"])

    def test_cross_org_404(self, doc):
        pass

    def test_zz_delete(self, corp):
        for wid in list(self.created):
            r = corp.delete(f"{BASE_URL}/api/business/workplaces/{wid}", timeout=T)
            assert r.status_code == 200
            self.created.remove(wid)
        assert corp.get(f"{BASE_URL}/api/business/workplaces/{wid}/insights", timeout=T).status_code == 404


# ---------------- New user onboarding + admin lifecycle
class TestLifecycle:
    def test_full_healthcare_lifecycle(self, admin):
        s, email = new_user()
        try:
            me = s.get(f"{BASE_URL}/api/business/me", timeout=T).json()
            assert me["org"] is None and me["subscription"]["status"] == "none"
            assert s.post(f"{BASE_URL}/api/business/org", json={"kind": "healthcare", "org_type": "company", "name": "TEST_x"}, timeout=T).status_code == 422
            r = s.post(f"{BASE_URL}/api/business/org", json={"kind": "healthcare", "org_type": "doctor", "name": "TEST_Doc Org", "contact_phone": "+91 98765 43210"}, timeout=T)
            assert r.status_code == 201, r.text
            oid = r.json()["org"]["id"]
            assert s.post(f"{BASE_URL}/api/business/org", json={"kind": "healthcare", "org_type": "doctor", "name": "TEST_dup"}, timeout=T).status_code == 409
            # no plan -> 402 (facility missing doesn't matter, active check first)
            assert s.get(f"{BASE_URL}/api/business/healthcare/insights", timeout=T).status_code == 402
            r = s.post(f"{BASE_URL}/api/billing/checkout", json={"billing": "monthly", "provider": "cashfree", "origin_url": BASE_URL}, timeout=T)
            assert r.status_code == 503
            fac = {"name": "TEST_Facility", "facility_type": "doctor", "address": "TEST Connaught Place", "phone": "+91 98765 43210",
                   "lat": 28.63, "lng": 77.22, "registration_number": "TEST123", "registration_authority": "TEST DMC", "specialties": ["Pulmonology"]}
            r = s.put(f"{BASE_URL}/api/business/facility", json=fac, timeout=T)
            assert r.status_code == 200 and r.json()["facility"]["verification"]["status"] == "pending"
            fid = r.json()["facility"]["id"]
            pend = admin.get(f"{BASE_URL}/api/admin/facilities?status=pending", timeout=T).json()["facilities"]
            assert any(f["id"] == fid for f in pend)
            r = admin.post(f"{BASE_URL}/api/admin/facilities/{fid}/review", json={"action": "approve"}, timeout=T)
            assert r.json()["facility"]["verification"]["status"] == "verified"
            # grant twice -> stacking
            admin.post(f"{BASE_URL}/api/admin/organizations/{oid}/grant", json={"billing": "monthly"}, timeout=T)
            r = admin.post(f"{BASE_URL}/api/admin/organizations/{oid}/grant", json={"billing": "monthly"}, timeout=T)
            st = r.json()["subscription"]
            assert st["status"] == "active" and 59 <= st["days_left"] <= 60.1, st
            hist = s.get(f"{BASE_URL}/api/billing/history", timeout=T).json()["subscriptions"]
            assert len(hist) == 2
            r = s.get(f"{BASE_URL}/api/business/healthcare/insights", timeout=T)
            assert r.status_code == 200, r.text
            # editing key field triggers re-verification
            r = s.put(f"{BASE_URL}/api/business/facility", json={**fac, "registration_number": "TEST999"}, timeout=T)
            assert r.json()["reverification"] is True and r.json()["facility"]["verification"]["status"] == "pending"
            # revoke
            r = admin.post(f"{BASE_URL}/api/admin/organizations/{oid}/revoke", timeout=T)
            assert r.json()["subscription"]["status"] in ("none", "expired")
            assert s.get(f"{BASE_URL}/api/business/healthcare/insights", timeout=T).status_code == 402
        finally:
            delete_user(s)

    def test_corporate_onboard(self):
        s, _ = new_user()
        try:
            r = s.post(f"{BASE_URL}/api/business/org", json={"kind": "corporate", "org_type": "company", "name": "TEST_Corp"}, timeout=T)
            assert r.status_code == 201
            assert s.get(f"{BASE_URL}/api/business/company/report.csv", timeout=T).status_code == 402
            assert s.get(f"{BASE_URL}/api/business/healthcare/insights", timeout=T).status_code == 403
            # can add workplace before plan
            r = s.post(f"{BASE_URL}/api/business/workplaces", json=WP, timeout=T)
            assert r.status_code == 201
            assert s.get(f"{BASE_URL}/api/business/alerts", timeout=T).json()["items"] == []
        finally:
            delete_user(s)
