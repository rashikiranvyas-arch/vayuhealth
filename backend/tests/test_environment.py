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
    assert 90 <= len(d["hours"]) <= 100
    h = d["hours"][30]
    for k in ["ts", "pm25", "pm10", "no2", "so2", "co", "o3", "temp", "humidity", "wind", "rain"]:
        assert h.get(k) is not None, k
    assert d["waqi"]["status"] in ("not_configured", "ok", "error")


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


def test_waqi_conversion_and_parsing(monkeypatch):
    assert env.index_to_conc(100, env.PM25_BP) == 35.4
    assert env.index_to_conc(150, env.PM10_BP) == 254
    monkeypatch.setenv("WAQI_API_TOKEN", "x")

    async def fake(client, url, params=None):
        if "map/bounds" in url:
            return {"status": "ok", "data": [
                {"lat": 28.9, "lon": 77.9, "uid": 1, "aqi": "50", "station": {"name": "Far"}},
                {"lat": 28.61, "lon": 77.21, "uid": 2, "aqi": "-", "station": {"name": "NoData"}},
                {"lat": 28.62, "lon": 77.22, "uid": 3, "aqi": "150", "station": {"name": "Near"}}]}
        assert "@3" in url
        return {"status": "ok", "data": {"aqi": 150, "city": {"name": "Anand Vihar, Delhi"}, "time": {"iso": "2026-12-06T10:00:00+05:30"}, "iaqi": {"pm25": {"v": 150}, "pm10": {"v": 90}}}}
    monkeypatch.setattr(env, "_get_json", fake)
    out = asyncio.run(env.fetch_waqi(None, 28.6139, 77.209))
    assert out["status"] == "ok" and out["station"].startswith("Anand Vihar") and out["pm25"] == 55.4 and out["pm10"] > 0 and out["distance_km"] < 5

    async def far_only(client, url, params=None):
        return {"status": "ok", "data": [{"lat": 28.0, "lon": 77.0, "uid": 9, "aqi": "99", "station": {"name": "x"}}]}
    monkeypatch.setattr(env, "_get_json", far_only)
    assert asyncio.run(env.fetch_waqi(None, 28.6139, 77.209))["status"] == "no_station"

    async def bad(client, url, params=None):
        raise RuntimeError("boom")
    monkeypatch.setattr(env, "_get_json", bad)
    assert asyncio.run(env.fetch_waqi(None, 1, 1))["status"] == "error"
    monkeypatch.delenv("WAQI_API_TOKEN")
    assert asyncio.run(env.fetch_waqi(None, 1, 1))["status"] == "not_configured"


def test_waqi_live_location_endpoint_delhi_and_mumbai():
    s = session()
    d = s.get(f"{API}/environment/location?lat=28.6139&lng=77.209").json()
    assert d["waqi"]["status"] in ("ok", "no_station"), d["waqi"]
    if d["waqi"]["status"] == "ok":
        assert d["waqi"]["distance_km"] <= 40 and "Delhi" in d["waqi"]["station"]
    m = s.get(f"{API}/environment/location?lat=19.076&lng=72.8777").json()
    if m["waqi"]["status"] == "ok":
        assert "Delhi" not in m["waqi"]["station"]
