# Stage 2/3 regression: env auth/validation, no password leaks, profile/prefs persistence
import os
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
BASE_URL = BASE_URL.rstrip("/")


def _leaks(obj):
    s = str(obj).lower()
    return "password" in s or "$2b$" in s


@pytest.fixture(scope="module")
def sess():
    s = requests.Session()
    email = f"test_s3_{uuid.uuid4().hex[:8]}@example.com"
    r = s.post(f"{BASE_URL}/api/auth/register", json={"full_name": "TEST_ Stage3", "email": email,
                                                       "password": "Secret123", "confirm_password": "Secret123"})
    assert r.status_code == 201, r.text
    assert not _leaks(r.json())
    s.email = email
    return s


# Environment endpoints require auth
@pytest.mark.parametrize("method,path,body", [
    ("get", "/api/environment/location?lat=28.6&lng=77.2", None),
    ("post", "/api/environment/overview", {"points": [{"id": "delhi", "lat": 28.6, "lng": 77.2}]}),
])
def test_env_requires_cookie(method, path, body):
    r = getattr(requests, method)(f"{BASE_URL}{path}", json=body)
    assert r.status_code == 401


# Invalid coordinates -> 422
@pytest.mark.parametrize("q", ["lat=91&lng=77", "lat=28&lng=181", "lat=abc&lng=77", "lat=-91&lng=0", "lng=77", "lat=nan&lng=77"])
def test_location_invalid_coords(sess, q):
    r = sess.get(f"{BASE_URL}/api/environment/location?{q}")
    assert r.status_code == 422, (q, r.status_code, r.text)


@pytest.mark.parametrize("body", [
    {"points": []},
    {"points": [{"id": "Bad ID!", "lat": 1, "lng": 1}]},
    {"points": [{"id": "x", "lat": 100, "lng": 1}]},
])
def test_overview_invalid(sess, body):
    assert sess.post(f"{BASE_URL}/api/environment/overview", json=body).status_code == 422


# Live data shape: waqi not configured, hours ~96
def test_location_live(sess):
    r = sess.get(f"{BASE_URL}/api/environment/location?lat=19.07&lng=72.87")
    assert r.status_code == 200
    d = r.json()
    # WAQI token is configured since stage 4; Mumbai stations may report no numeric aqi
    assert d["waqi"]["status"] in ("ok", "no_station", "error")
    if d["waqi"]["status"] == "ok":
        assert d["waqi"]["distance_km"] <= 40
    assert d["status"]["weather"] == "ok" and d["status"]["air_quality"] == "ok"
    assert len(d["hours"]) >= 90
    assert isinstance(d["hours"][0]["pm25"], (int, float))


# No endpoint returns password/password_hash
def test_no_password_leak(sess):
    for path in ["/api/auth/me", "/api/me/profile", "/api/me/preferences", "/api/assistant/history"]:
        r = sess.get(f"{BASE_URL}{path}")
        assert r.status_code == 200, path
        assert not _leaks(r.json()), path
    r = sess.put(f"{BASE_URL}/api/me/profile", json={"full_name": "TEST_ Renamed", "phone": "+91 98765 43210"})
    assert r.status_code == 200 and not _leaks(r.json())
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": sess.email, "password": "Secret123"})
    assert r.status_code == 200 and not _leaks(r.json())


def test_profile_and_prefs_persist(sess):
    r = sess.put(f"{BASE_URL}/api/me/profile", json={"country": "India", "state": "Maharashtra", "city": "Mumbai", "preferred_location": "mumbai"})
    assert r.status_code == 200
    g = sess.get(f"{BASE_URL}/api/me/profile").json()
    assert g["city"] == "Mumbai" and g["preferred_location"] == "mumbai" and g["full_name"] == "TEST_ Renamed"
    assert sess.put(f"{BASE_URL}/api/me/profile", json={"phone": "abc"}).status_code == 422
    r = sess.put(f"{BASE_URL}/api/me/preferences", json={"temp_unit": "F", "notifications": {"aqi_threshold": 200, "pm25_threshold": 80,
                 "channels": {"email": False, "push": True, "sms": True, "whatsapp": False}, "daily_digest": False}})
    assert r.status_code == 200
    g = sess.get(f"{BASE_URL}/api/me/preferences").json()
    assert g["temp_unit"] == "F" and g["notifications"]["aqi_threshold"] == 200 and g["notifications"]["channels"]["sms"] is True
