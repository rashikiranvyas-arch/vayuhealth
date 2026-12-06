import asyncio, os, uuid, requests, sys
sys.path.insert(0, "/app/backend")
import environment as env

BASE = open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
API = f"{BASE}/api"


def session():
    s = requests.Session()
    pw = "Secret123"
    r = s.post(f"{API}/auth/register", json={"full_name": "Env Tester", "email": f"e_{uuid.uuid4().hex[:8]}@example.com", "password": pw, "confirm_password": pw})
    assert r.status_code == 201
    return s


def test_requires_auth():
    assert requests.get(f"{API}/environment/location?lat=28.6&lng=77.2").status_code == 401
    assert requests.post(f"{API}/environment/overview", json={"points": [{"id": "delhi", "lat": 28.6, "lng": 77.2}]}).status_code == 401


def test_location_live_data():
    s = session()
    r = s.get(f"{API}/environment/location?lat=28.6139&lng=77.209")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["status"]["weather"] == "ok" and d["status"]["air_quality"] == "ok"
    assert 115 <= len(d["hours"]) <= 125
    h = d["hours"][30]
    for k in ["ts", "pm25", "pm10", "no2", "so2", "co", "o3", "temp", "humidity", "wind", "rain"]:
        assert h.get(k) is not None, k
    assert d["status"]["station"] in ("not_configured", "ok", "no_station")
    assert d["summary"]["aqi"] is not None and d["summary"]["source"] in ("station", "model")


def test_location_validation():
    s = session()
    assert s.get(f"{API}/environment/location?lat=999&lng=0").status_code == 422
    assert s.get(f"{API}/environment/location").status_code == 422
    assert s.post(f"{API}/environment/overview", json={"points": []}).status_code == 422
    assert s.post(f"{API}/environment/overview", json={"points": [{"id": "BAD ID", "lat": 1, "lng": 1}]}).status_code == 422


def test_overview_multi_city():
    s = session()
    pts = [{"id": "delhi", "lat": 28.6139, "lng": 77.209}, {"id": "mumbai", "lat": 19.076, "lng": 72.8777}, {"id": "london", "lat": 51.5072, "lng": -0.1276}]
    d = s.post(f"{API}/environment/overview", json={"points": pts}).json()
    assert d["status"] == "ok" and set(d["points"]) == {"delhi", "mumbai", "london"}
