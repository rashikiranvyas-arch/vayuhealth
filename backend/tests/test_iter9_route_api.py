# Iteration 9: /api/route public-URL tests (OSRM road route, validation, auth)
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
if not BASE_URL:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip()
BASE_URL = BASE_URL.rstrip("/")


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    email = f"TEST_route_{uuid.uuid4().hex[:8]}@example.com"
    r = s.post(f"{BASE_URL}/api/auth/register", json={"full_name": "TEST Route", "email": email, "password": "Secret123", "confirm_password": "Secret123"})
    assert r.status_code in (200, 201), r.text
    yield s
    s.request("DELETE", f"{BASE_URL}/api/me", json={"password": "Secret123"})


def test_route_requires_auth():
    r = requests.get(f"{BASE_URL}/api/route", params={"from_lat": 28.6469, "from_lng": 77.3164, "to_lat": 28.6315, "to_lng": 77.2167})
    assert r.status_code == 401


def test_route_anand_vihar_cp(client):
    r = client.get(f"{BASE_URL}/api/route", params={"from_lat": 28.6469, "from_lng": 77.3164, "to_lat": 28.6315, "to_lng": 77.2167}, timeout=30)
    assert r.status_code == 200
    d = r.json()
    assert d["kind"] == "road"
    assert 10 <= d["distance_km"] <= 18
    assert isinstance(d["duration_min"], int)
    assert 2 <= len(d["coordinates"]) <= 201
    wps = d["waypoints"]
    assert 3 <= len(wps) <= 7
    kms = [w["km"] for w in wps]
    assert kms[0] == 0 and kms == sorted(kms)
    assert abs(kms[-1] - d["distance_km"]) < 1.0
    assert d["from"] == {"lat": 28.6469, "lng": 77.3164}


def test_route_mumbai(client):
    r = client.get(f"{BASE_URL}/api/route", params={"from_lat": 19.0596, "from_lng": 72.8295, "to_lat": 19.1176, "to_lng": 72.9060}, timeout=30)
    assert r.status_code == 200
    assert r.json()["kind"] == "road"


@pytest.mark.parametrize("params", [
    {"from_lat": 28.6, "from_lng": 77.2, "to_lat": 19.07, "to_lng": 72.87},  # >150 km
    {"from_lat": 95, "from_lng": 77.2, "to_lat": 28.6, "to_lng": 77.2},
    {"from_lat": "abc", "from_lng": 77.2, "to_lat": 28.6, "to_lng": 77.2},
    {"from_lat": 28.6, "from_lng": 77.2},
])
def test_route_validation(client, params):
    r = client.get(f"{BASE_URL}/api/route", params=params)
    assert r.status_code == 422


def test_route_same_point(client):
    r = client.get(f"{BASE_URL}/api/route", params={"from_lat": 28.6315, "from_lng": 77.2167, "to_lat": 28.6315, "to_lng": 77.2167}, timeout=30)
    assert r.status_code == 200, r.text
    d = r.json()
    assert len(d["waypoints"]) >= 3
