import os, uuid, requests

BASE = os.environ.get("REACT_APP_BACKEND_URL") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
API = f"{BASE}/api"
PW = "Secret123"


def new_user():
    s = requests.Session()
    email = f"t_{uuid.uuid4().hex[:8]}@example.com"
    r = s.post(f"{API}/auth/register", json={"full_name": "Test User", "email": email, "password": PW, "confirm_password": PW})
    assert r.status_code == 201, r.text
    return s, email, r.json()["user"]


def test_register_validation():
    base = {"full_name": "A B", "email": "x@example.com", "password": PW, "confirm_password": PW}
    assert requests.post(f"{API}/auth/register", json={**base, "email": "bad"}).status_code == 422
    assert requests.post(f"{API}/auth/register", json={**base, "password": "short1", "confirm_password": "short1"}).status_code == 422
    assert requests.post(f"{API}/auth/register", json={**base, "password": "allletters", "confirm_password": "allletters"}).status_code == 422
    r = requests.post(f"{API}/auth/register", json={**base, "confirm_password": "Other1234"})
    assert r.status_code == 422 and "match" in r.json()["detail"]
    assert requests.post(f"{API}/auth/register", json={**base, "full_name": ""}).status_code == 422


def test_register_login_logout_flow():
    s, email, user = new_user()
    assert "password" not in str(user).lower()
    assert s.get(f"{API}/auth/me").json()["user"]["email"] == email
    dup = requests.post(f"{API}/auth/register", json={"full_name": "Dup", "email": email.upper(), "password": PW, "confirm_password": PW})
    assert dup.status_code == 409
    assert requests.post(f"{API}/auth/login", json={"email": email, "password": "Wrong1234"}).status_code == 401
    s2 = requests.Session()
    r = s2.post(f"{API}/auth/login", json={"email": email, "password": PW})
    assert r.status_code == 200 and "password" not in r.text.lower()
    assert "httponly" in r.headers["set-cookie"].lower()
    assert s2.get(f"{API}/me/profile").status_code == 200
    assert s2.post(f"{API}/auth/logout").status_code == 200
    assert s2.get(f"{API}/me/profile").status_code == 401


def test_protected_routes_need_auth():
    for m, p in [("get", "/auth/me"), ("get", "/me/profile"), ("put", "/me/profile"), ("get", "/me/preferences"), ("put", "/me/preferences"), ("get", "/assistant/history")]:
        assert getattr(requests, m)(f"{API}{p}", **({"json": {}} if m == "put" else {})).status_code == 401, p
    assert requests.get(f"{API}/auth/me", cookies={"vayu_session": "garbage"}).status_code == 401


def test_profile_update_and_isolation():
    a, email_a, ua = new_user()
    b, email_b, ub = new_user()
    r = a.put(f"{API}/me/profile", json={"full_name": "Alice Rao", "phone": "+91 98765 43210", "country": "India", "state": "Karnataka", "city": "Bengaluru", "preferred_location": "bengaluru", "id": ub["id"], "user_id": ub["id"], "email": "evil@example.com", "role": "admin"})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["full_name"] == "Alice Rao" and d["city"] == "Bengaluru" and d["email"] == email_a
    assert a.get(f"{API}/me/profile").json()["preferred_location"] == "bengaluru"
    pb = b.get(f"{API}/me/profile").json()
    assert pb["full_name"] == "Test User" and pb["preferred_location"] == "delhi" and pb["phone"] == ""
    assert a.get(f"{API}/auth/me").json()["user"]["role"] == "user"
    assert a.put(f"{API}/me/profile", json={"phone": "abc"}).status_code == 422
    assert a.put(f"{API}/me/profile", json={"preferred_location": "../x"}).status_code == 422


def test_preferences():
    s, _, _ = new_user()
    p = s.get(f"{API}/me/preferences").json()
    assert p["temp_unit"] == "C" and p["aqi_unit"] == "NAQI" and p["language"] == "en"
    r = s.put(f"{API}/me/preferences", json={"temp_unit": "F", "notifications": {"aqi_threshold": 120, "pm25_threshold": 40, "channels": {"email": False, "push": True, "sms": False, "whatsapp": False}, "daily_digest": False}})
    assert r.status_code == 200 and r.json()["temp_unit"] == "F"
    assert s.get(f"{API}/me/preferences").json()["notifications"]["aqi_threshold"] == 120
    assert s.put(f"{API}/me/preferences", json={"temp_unit": "K"}).status_code == 422
