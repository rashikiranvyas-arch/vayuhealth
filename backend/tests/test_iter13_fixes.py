# Iteration 13: verifies fixes from iteration 12 (plan/facility match, priority placement, 25 km radius, impression dedupe)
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
T = 90
Q = (28.6400, 77.1880)  # search point near doc@ facility (28.6445, 77.191)
FAC = {"name": "TEST_Doctor Facility", "facility_type": "doctor", "address": "TEST Karol Bagh", "phone": "+91 98765 43210",
       "lat": 28.6420, "lng": 77.1890, "registration_number": "TEST13", "registration_authority": "TEST DMC", "specialties": ["Pulmonology"]}


def login(email):
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": PW}, timeout=30)
    if r.status_code != 200:
        pytest.skip(f"login failed {email}")
    return s


def new_user():
    s = requests.Session()
    email = f"test_{uuid.uuid4().hex[:8]}@vayuhealth-test.in"
    r = s.post(f"{BASE_URL}/api/auth/register", json={"full_name": "TEST_ User", "email": email, "password": PW, "confirm_password": PW}, timeout=30)
    assert r.status_code == 201, r.text
    return s


@pytest.fixture(scope="module")
def admin():
    return login(ADMIN)


@pytest.fixture(scope="module")
def corp():
    return login(CORP)


@pytest.fixture(scope="module")
def doc():
    return login(DOC)


@pytest.fixture(scope="module")
def doctor_org(admin):
    """TEST doctor-plan org with verified + granted facility near doc@; deleted at teardown."""
    s = new_user()
    r = s.post(f"{BASE_URL}/api/business/org", json={"kind": "healthcare", "org_type": "doctor", "name": "TEST_Doctor13"}, timeout=T)
    assert r.status_code == 201, r.text
    oid = r.json()["org"]["id"]
    info = {"s": s, "oid": oid}
    yield info
    s.delete(f"{BASE_URL}/api/me", json={"password": PW}, timeout=30)


# FIX 1: plan / facility type match
class TestPlanMatch:
    @pytest.mark.parametrize("ft", ["clinic", "respiratory_clinic", "hospital"])
    def test_doctor_plan_rejects_clinic_types(self, doctor_org, ft):
        r = doctor_org["s"].put(f"{BASE_URL}/api/business/facility", json={**FAC, "facility_type": ft}, timeout=T)
        assert r.status_code == 422, r.text
        assert "plan" in r.json()["detail"].lower()

    def test_clinic_plan_rejects_doctor_types(self):
        s = new_user()
        try:
            assert s.post(f"{BASE_URL}/api/business/org", json={"kind": "healthcare", "org_type": "clinic", "name": "TEST_Clinic13"}, timeout=T).status_code == 201
            for ft in ("doctor", "dispensary"):
                assert s.put(f"{BASE_URL}/api/business/facility", json={**FAC, "facility_type": ft}, timeout=T).status_code == 422
            r = s.put(f"{BASE_URL}/api/business/facility", json={**FAC, "facility_type": "hospital", "lat": 19.07, "lng": 72.87}, timeout=T)
            assert r.status_code == 200 and r.json()["facility"]["facility_type"] == "hospital"
            assert s.get(f"{BASE_URL}/api/business/facility", timeout=T).json()["facility"]["facility_type"] == "hospital"
        finally:
            s.delete(f"{BASE_URL}/api/me", json={"password": PW}, timeout=30)

    def test_doctor_plan_accepts_dispensary_then_doctor(self, doctor_org, admin):
        s = doctor_org["s"]
        assert s.put(f"{BASE_URL}/api/business/facility", json={**FAC, "facility_type": "dispensary"}, timeout=T).status_code == 200
        r = s.put(f"{BASE_URL}/api/business/facility", json=FAC, timeout=T)
        assert r.status_code == 200 and r.json()["facility"]["facility_type"] == "doctor"
        fid = r.json()["facility"]["id"]
        doctor_org["fid"] = fid
        # track before verification must not count
        login(CORP).post(f"{BASE_URL}/api/care/track", json={"facility_id": fid, "action": "call"}, timeout=T)
        assert admin.post(f"{BASE_URL}/api/admin/facilities/{fid}/review", json={"action": "approve"}, timeout=T).status_code == 200
        assert admin.post(f"{BASE_URL}/api/admin/organizations/{doctor_org['oid']}/grant", json={"billing": "monthly"}, timeout=T).status_code == 200


# FIX 2 + FIX 4: priority placement and impression dedupe
class TestPriorityAndDedupe:
    def test_clinic_before_doctor_same_band(self, doctor_org, corp):
        assert doctor_org.get("fid"), "facility setup failed"
        r = corp.get(f"{BASE_URL}/api/care/nearby", params={"lat": Q[0], "lng": Q[1], "radius_km": 10}, timeout=T)
        assert r.status_code == 200
        items = r.json()["items"]
        ver = [i for i in items if i["verified"]]
        ids = [i["id"] for i in ver]
        assert doctor_org["fid"] in ids, ids
        d = next(i for i in ver if i["id"] == doctor_org["fid"])
        assert d["plan"] == "doctor"
        clinic = [i for i in ver if i.get("plan") == "clinic" and i["distance_km"] <= 3]
        assert clinic, "doc@ clinic not in verified list"
        assert d["distance_km"] < clinic[0]["distance_km"]  # doctor closer but ranks after
        assert ids.index(clinic[0]["id"]) < ids.index(d["id"])

    def test_impressions_dedupe(self, doctor_org, corp, doc):
        for _ in range(3):
            assert corp.get(f"{BASE_URL}/api/care/nearby", params={"lat": Q[0], "lng": Q[1], "radius_km": 10}, timeout=T).status_code == 200
        doc.get(f"{BASE_URL}/api/care/nearby", params={"lat": Q[0], "lng": Q[1], "radius_km": 10}, timeout=T)
        doc.get(f"{BASE_URL}/api/care/nearby", params={"lat": Q[0], "lng": Q[1], "radius_km": 10}, timeout=T)
        for _ in range(3):
            corp.post(f"{BASE_URL}/api/care/track", json={"facility_id": doctor_org["fid"], "action": "directions"}, timeout=T)
        r = doctor_org["s"].get(f"{BASE_URL}/api/business/healthcare/insights", timeout=T)
        assert r.status_code == 200, r.text
        tot = r.json()["visibility"]["totals"]
        print("totals", tot)
        assert tot["impressions"] == 2, tot  # corp once + doc once
        assert tot["directions"] == 1, tot
        assert tot["call"] == 0, tot  # tracked while pending -> not counted


# FIX 3: 25 km public scope
class TestWideRadius:
    def test_25km(self, corp):
        t0 = time.time()
        r = corp.get(f"{BASE_URL}/api/care/nearby", params={"lat": 28.6139, "lng": 77.2090, "radius_km": 25}, timeout=120)
        el = time.time() - t0
        assert r.status_code == 200
        d = r.json()
        print("25km", el, d["osm_status"], d["counts"], d["public_scope"])
        assert d["public_scope"] == "hospitals and respiratory specialists"
        assert d["radius_km"] == 25
        assert d["osm_status"] in ("ok", "stale"), d["osm_status"]
        assert d["counts"]["public"] > 0
        pub = [i for i in d["items"] if not i["verified"]]
        assert all(i["type"] in ("hospital", "respiratory_clinic") or i["respiratory"] for i in pub), {i["type"] for i in pub}

    def test_10km_scope(self, corp):
        d = corp.get(f"{BASE_URL}/api/care/nearby", params={"lat": 28.6139, "lng": 77.2090, "radius_km": 10}, timeout=T).json()
        assert d["public_scope"] == "hospitals, clinics and doctors"
        assert d["counts"]["public"] > 0


# Regression
class TestRegression:
    def test_doc_insights(self, doc):
        r = doc.get(f"{BASE_URL}/api/business/healthcare/insights", timeout=T)
        assert r.status_code == 200 and r.json()["facility"]["verification"]["status"] == "verified"

    def test_corp_workplace_insights(self, corp):
        wps = corp.get(f"{BASE_URL}/api/business/workplaces", timeout=T).json()["workplaces"]
        assert wps
        assert corp.get(f"{BASE_URL}/api/business/workplaces/{wps[0]['id']}/insights", timeout=T).status_code == 200

    def test_admin_lists(self, admin):
        assert admin.get(f"{BASE_URL}/api/admin/organizations", timeout=T).status_code == 200
        assert admin.get(f"{BASE_URL}/api/admin/facilities", timeout=T).status_code == 200
