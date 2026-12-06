import uuid
import requests
import route

API = open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0] + "/api"


def test_pick_waypoints_includes_ends_and_is_bounded():
    coords = [[28.0 + i * 0.005, 77.0] for i in range(100)]
    wp = route.pick_waypoints(coords)
    assert 3 <= len(wp) <= 7 and wp[0]["km"] == 0 and wp[-1]["lat"] == coords[-1][0]
    assert [w["km"] for w in wp] == sorted(w["km"] for w in wp)
    assert len(route.pick_waypoints(coords[:2])) == 3


def test_straight_line_fallback_is_labelled():
    r = route.straight_line((28.6, 77.2), (28.7, 77.3))
    assert r["kind"] == "straight_line" and "unavailable" in r["provider"] and r["duration_min"] is None
    assert r["waypoints"][0]["lat"] == 28.6


def test_route_endpoint():
    assert requests.get(f"{API}/route?from_lat=1&from_lng=1&to_lat=2&to_lng=2").status_code == 401
    s = requests.Session()
    pw = "Secret123"
    s.post(f"{API}/auth/register", json={"full_name": "Route T", "email": f"rt_{uuid.uuid4().hex[:6]}@example.com", "password": pw, "confirm_password": pw})
    assert s.get(f"{API}/route?from_lat=99&from_lng=1&to_lat=2&to_lng=2").status_code == 422
    assert s.get(f"{API}/route?from_lat=28.6&from_lng=77.2&to_lat=19.0&to_lng=72.8").status_code == 422
    r = s.get(f"{API}/route?from_lat=28.6469&from_lng=77.3164&to_lat=28.6315&to_lng=77.2167")
    j = r.json()
    assert r.status_code == 200 and j["kind"] in ("road", "straight_line") and 3 <= len(j["waypoints"]) <= 7 and len(j["coordinates"]) <= 201
    assert 8 < j["distance_km"] < 25
