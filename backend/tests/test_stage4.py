import uuid, requests

BASE = open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
API = f"{BASE}/api"
PW = "Secret123"


def new_session():
    s = requests.Session()
    email = f"s4_{uuid.uuid4().hex[:8]}@example.com"
    assert s.post(f"{API}/auth/register", json={"full_name": "Stage Four", "email": email, "password": PW, "confirm_password": PW}).status_code == 201
    return s, email


def test_history_requires_auth_and_validates():
    assert requests.get(f"{API}/environment/history?lat=28.6&lng=77.2&days=7").status_code == 401
    s, _ = new_session()
    assert s.get(f"{API}/environment/history?lat=28.6&lng=77.2&days=5").status_code == 422
    assert s.get(f"{API}/environment/history?lat=999&lng=77.2&days=7").status_code == 422


def test_history_real_daily_data():
    s, _ = new_session()
    d7 = s.get(f"{API}/environment/history?lat=19.076&lng=72.8777&days=7").json()
    d30 = s.get(f"{API}/environment/history?lat=19.076&lng=72.8777&days=30").json()
    assert d7["status"] == "ok" and len(d7["days"]) == 7
    assert d30["status"] == "ok" and 28 <= len(d30["days"]) <= 30
    row = d7["days"][-1]
    assert row["pm25"] > 0 and row["pm10"] > 0 and row["date"] < __import__("datetime").date.today().isoformat() + "z"
    assert d7["days"] == d30["days"][-7:]


def test_delete_account_flow():
    s, email = new_session()
    s.put(f"{API}/me/profile", json={"phone": "+91 99999 99999"})
    assert requests.delete(f"{API}/me", json={"password": PW}).status_code == 401
    assert s.delete(f"{API}/me", json={"password": "Wrong12345"}).status_code == 403
    assert s.get(f"{API}/auth/me").status_code == 200
    r = s.delete(f"{API}/me", json={"password": PW})
    assert r.status_code == 200 and r.json() == {"ok": True}
    assert s.get(f"{API}/auth/me").status_code == 401
    assert requests.post(f"{API}/auth/login", json={"email": email, "password": PW}).status_code == 401
    s2 = requests.Session()
    assert s2.post(f"{API}/auth/register", json={"full_name": "Again", "email": email, "password": PW, "confirm_password": PW}).status_code == 201
    assert s2.get(f"{API}/me/profile").json()["phone"] == ""
