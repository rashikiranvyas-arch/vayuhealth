import uuid
import requests

API = open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0] + "/api"


def user():
    s = requests.Session()
    pw = "Secret123"
    email = f"pl_{uuid.uuid4().hex[:8]}@example.com"
    assert s.post(f"{API}/auth/register", json={"full_name": "Place T", "email": email, "password": pw, "confirm_password": pw}).status_code in (200, 201)
    return s, email, pw


def test_places_require_auth_and_validate():
    assert requests.get(f"{API}/places").status_code == 401
    s, _, _ = user()
    assert s.put(f"{API}/places/gym", json={"lat": 1, "lng": 1}).status_code == 422
    assert s.put(f"{API}/places/home", json={"lat": 99, "lng": 1}).status_code == 422
    assert s.get(f"{API}/geo/search?q=ab").status_code == 422


def test_save_replace_isolated_and_delete():
    a, _, _ = user()
    b, _, _ = user()
    assert a.get(f"{API}/places").json() == {"home": None, "work": None}
    r = a.put(f"{API}/places/home", json={"lat": 19.0596, "lng": 72.8295, "name": "My flat"})
    assert r.status_code == 200 and r.json()["name"] == "My flat"
    a.put(f"{API}/places/work", json={"lat": 19.1176, "lng": 72.906})
    got = a.get(f"{API}/places").json()
    assert got["home"]["name"] == "My flat" and got["work"]["lat"] == 19.1176 and got["work"]["name"]
    a.put(f"{API}/places/home", json={"lat": 28.6, "lng": 77.2, "name": "Moved"})
    assert a.get(f"{API}/places").json()["home"]["name"] == "Moved"
    assert b.get(f"{API}/places").json() == {"home": None, "work": None}
    assert a.delete(f"{API}/places/work").status_code == 200
    assert a.get(f"{API}/places").json()["work"] is None


def test_search_returns_places():
    s, _, _ = user()
    r = s.get(f"{API}/geo/search?q=Connaught Place Delhi")
    assert r.status_code == 200 and r.json()["results"] and "lat" in r.json()["results"][0]


def test_account_deletion_removes_saved_places():
    s, email, pw = user()
    s.put(f"{API}/places/home", json={"lat": 19.0, "lng": 72.8, "name": "H"})
    r = s.request("DELETE", f"{API}/me", json={"password": pw})
    assert r.status_code in (200, 204), r.text
    login = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
    assert login.status_code in (401, 400)
