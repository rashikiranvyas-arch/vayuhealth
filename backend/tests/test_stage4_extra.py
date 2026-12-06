# Stage 4 extra: WAQI nearest-station per city, history per city, delete-account isolation
import os
import uuid
import pytest
import requests

BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]).rstrip("/")
API = f"{BASE_URL}/api"
PW = "Secret123"

CITIES = {"delhi": (28.6139, 77.209), "mumbai": (19.076, 72.8777), "bengaluru": (12.9716, 77.5946),
          "kolkata": (22.5726, 88.3639), "london": (51.5072, -0.1276), "singapore": (1.3521, 103.8198)}


def register(name="TEST_S4X"):
    s = requests.Session()
    email = f"test_s4x_{uuid.uuid4().hex[:8]}@example.com"
    r = s.post(f"{API}/auth/register", json={"full_name": name, "email": email, "password": PW, "confirm_password": PW})
    assert r.status_code == 201
    return s, email


@pytest.fixture(scope="module")
def sess():
    s, _ = register()
    yield s
    s.delete(f"{API}/me", json={"password": PW})


# WAQI: station must be within 40 km, never a far-away station
@pytest.mark.parametrize("city", list(CITIES))
def test_waqi_station_distance(sess, city):
    lat, lng = CITIES[city]
    d = sess.get(f"{API}/environment/location?lat={lat}&lng={lng}").json()
    w = d["waqi"]
    assert w["status"] in ("ok", "no_station", "error")
    if w["status"] == "ok":
        assert 0 <= w["distance_km"] <= 40
        assert w["pm25"] is not None or w["pm10"] is not None
        assert isinstance(w["station"], str)
        if city == "mumbai":
            assert "delhi" not in w["station"].lower()
    print(city, w.get("status"), w.get("station"), w.get("distance_km"))
    assert d["status"]["air_quality"] == "ok"


# History: values differ between cities
def test_history_differs_per_city(sess):
    a = sess.get(f"{API}/environment/history?lat=28.6139&lng=77.209&days=7").json()
    b = sess.get(f"{API}/environment/history?lat=51.5072&lng=-0.1276&days=7").json()
    assert a["status"] == "ok" and b["status"] == "ok"
    assert len(a["days"]) == 7 and len(b["days"]) == 7
    assert [x["pm25"] for x in a["days"]] != [x["pm25"] for x in b["days"]]
    dates = [x["date"] for x in a["days"]]
    assert dates == sorted(dates) and len(set(dates)) == 7


# Delete account: removes A only, B untouched
def test_delete_account_isolation():
    a, ea = register("TEST_A")
    b, eb = register("TEST_B")
    b.put(f"{API}/me/profile", json={"phone": "+910000000000", "city": "TEST_City"})
    b.put(f"{API}/me/preferences", json={"temp_unit": "F"})
    a.put(f"{API}/me/profile", json={"phone": "+911111111111"})
    assert a.delete(f"{API}/me", json={}).status_code == 422
    assert a.delete(f"{API}/me", json={"password": "Wrong1234"}).status_code == 403
    r = a.delete(f"{API}/me", json={"password": PW})
    assert r.status_code == 200
    assert "vayu_session" in r.headers.get("set-cookie", "")
    assert a.get(f"{API}/me/profile").status_code == 401
    assert requests.post(f"{API}/auth/login", json={"email": ea, "password": PW}).json()["detail"] == "Incorrect email or password"
    # B intact
    pb = b.get(f"{API}/me/profile").json()
    assert pb["phone"] == "+910000000000" and pb["city"] == "TEST_City"
    assert b.get(f"{API}/me/preferences").json()["temp_unit"] == "F"
    assert requests.post(f"{API}/auth/login", json={"email": eb, "password": PW}).status_code == 200
    # old cookie replay after deletion
    assert b.delete(f"{API}/me", json={"password": PW}).status_code == 200
