# Stage-2 custom auth edge cases: lockout, tampered/expired JWT, email case, validation, isolation, DB hashing
import os
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
import requests
from dotenv import dotenv_values
from pymongo import MongoClient

BASE = (os.environ.get("REACT_APP_BACKEND_URL") or dotenv_values("/app/frontend/.env")["REACT_APP_BACKEND_URL"]).rstrip("/")
API = f"{BASE}/api"
PW = "Secret123"
BENV = dotenv_values("/app/backend/.env")
mdb = MongoClient(BENV["MONGO_URL"])[BENV["DB_NAME"]]
CREATED = []


def new_user(name="TEST_User", email=None):
    s = requests.Session()
    email = email or f"test_{uuid.uuid4().hex[:8]}@example.com"
    r = s.post(f"{API}/auth/register", json={"full_name": name, "email": email, "password": PW, "confirm_password": PW})
    assert r.status_code == 201, r.text
    CREATED.append(r.json()["user"]["id"])
    return s, email, r.json()["user"]


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for uid in CREATED:
        mdb.users.delete_one({"id": uid})
        mdb.user_profiles.delete_one({"user_id": uid})
        mdb.user_preferences.delete_one({"user_id": uid})
        mdb.chat_messages.delete_many({"user_id": uid})


# Brute force lockout
def test_lockout_after_5_failures():
    s, email, _ = new_user()
    codes = [requests.post(f"{API}/auth/login", json={"email": email, "password": "Wrong1234"}).status_code for _ in range(5)]
    assert codes == [401] * 5
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": PW})
    assert r.status_code == 429, r.text
    # lockout is case-insensitive
    assert requests.post(f"{API}/auth/login", json={"email": email.upper(), "password": PW}).status_code == 429
    # other email unaffected
    _, e2, _ = new_user()
    assert requests.post(f"{API}/auth/login", json={"email": e2, "password": PW}).status_code == 200


# Successful login resets failure counter
def test_success_resets_fail_counter():
    _, email, _ = new_user()
    for _ in range(4):
        requests.post(f"{API}/auth/login", json={"email": email, "password": "Wrong1234"})
    assert requests.post(f"{API}/auth/login", json={"email": email, "password": PW}).status_code == 200
    for _ in range(4):
        assert requests.post(f"{API}/auth/login", json={"email": email, "password": "Wrong1234"}).status_code == 401
    assert requests.post(f"{API}/auth/login", json={"email": email, "password": PW}).status_code == 200


# Tampered / expired / wrong-secret / deleted-user tokens
def test_tampered_and_expired_tokens():
    s, _, u = new_user()
    tok = s.cookies.get("vayu_session")
    assert tok
    bad = tok[:-3] + ("aaa" if not tok.endswith("aaa") else "bbb")
    assert requests.get(f"{API}/auth/me", cookies={"vayu_session": bad}).status_code == 401
    secret = BENV["JWT_SECRET"]
    exp = jwt.encode({"sub": u["id"], "iat": datetime.now(timezone.utc) - timedelta(days=8), "exp": datetime.now(timezone.utc) - timedelta(days=1)}, secret, algorithm="HS256")
    assert requests.get(f"{API}/auth/me", cookies={"vayu_session": exp}).status_code == 401
    forged = jwt.encode({"sub": u["id"], "exp": datetime.now(timezone.utc) + timedelta(days=1)}, "wrong-secret", algorithm="HS256")
    assert requests.get(f"{API}/auth/me", cookies={"vayu_session": forged}).status_code == 401
    none_alg = jwt.encode({"sub": u["id"]}, None, algorithm="none") if hasattr(jwt, "encode") else None
    assert requests.get(f"{API}/auth/me", cookies={"vayu_session": none_alg}).status_code == 401
    ghost = jwt.encode({"sub": str(uuid.uuid4()), "exp": datetime.now(timezone.utc) + timedelta(days=1)}, secret, algorithm="HS256")
    assert requests.get(f"{API}/auth/me", cookies={"vayu_session": ghost}).status_code == 401


# Email case-insensitivity on register + login
def test_email_case_insensitive():
    mixed = f"Test_{uuid.uuid4().hex[:6]}@Example.COM"
    s, _, u = new_user(email=mixed)
    assert u["email"] == mixed.lower()
    r = requests.post(f"{API}/auth/login", json={"email": mixed.upper(), "password": PW})
    assert r.status_code == 200
    dup = requests.post(f"{API}/auth/register", json={"full_name": "TEST_Dup", "email": mixed.lower(), "password": PW, "confirm_password": PW})
    assert dup.status_code == 409 and dup.json()["detail"] == "An account with this email already exists"


# Register validation edge cases
@pytest.mark.parametrize("patch", [
    {"password": "onlyletters", "confirm_password": "onlyletters"},
    {"password": "12345678", "confirm_password": "12345678"},
    {"password": "Ab1", "confirm_password": "Ab1"},
    {"full_name": "     "},
    {"full_name": " a "},
    {"email": "no-at-sign.com"},
])
def test_register_rejects(patch):
    body = {"full_name": "TEST_Ok", "email": f"test_{uuid.uuid4().hex[:8]}@example.com", "password": PW, "confirm_password": PW, **patch}
    r = requests.post(f"{API}/auth/register", json=body)
    assert r.status_code == 422, r.text
    assert isinstance(r.json()["detail"], str)


def test_register_collapses_whitespace_name():
    _, _, u = new_user(name="  TEST_Spacey    Name  ")
    assert u["full_name"] == "TEST_Spacey Name"


# Profile update: whitespace-only name must not blank the user's name
def test_profile_whitespace_name_rejected():
    s, _, _ = new_user(name="TEST_Keep Name")
    r = s.put(f"{API}/me/profile", json={"full_name": "      "})
    after = s.get(f"{API}/auth/me").json()["user"]["full_name"]
    assert r.status_code == 422 or after == "TEST_Keep Name", f"status={r.status_code} name now={after!r}"


# Isolation & mass assignment
def test_profile_ignores_privileged_fields_and_isolation():
    a, ea, ua = new_user(name="TEST_Alice")
    b, eb, ub = new_user(name="TEST_Bob")
    r = a.put(f"{API}/me/profile", json={"city": "Pune", "user_id": ub["id"], "email": "evil@example.com", "role": "admin", "password_hash": "x"})
    assert r.status_code == 200
    assert r.json()["user_id"] == ua["id"] and r.json()["email"] == ea
    me = a.get(f"{API}/auth/me").json()["user"]
    assert me["role"] == "user" and me["email"] == ea
    assert b.get(f"{API}/me/profile").json()["city"] == ""
    a.put(f"{API}/me/preferences", json={"temp_unit": "F"})
    assert b.get(f"{API}/me/preferences").json()["temp_unit"] == "C"
    dbu = mdb.users.find_one({"id": ua["id"]})
    assert dbu["role"] == "user" and dbu["password_hash"] != "x"


# No password leakage, bcrypt hash in DB, unique index
def test_no_password_leak_and_bcrypt():
    s, email, u = new_user()
    for p in ["/auth/me", "/me/profile", "/me/preferences"]:
        t = s.get(f"{API}{p}").text.lower()
        assert "password" not in t and PW.lower() not in t
    d = mdb.users.find_one({"id": u["id"]})
    assert d["password_hash"].startswith("$2b$")
    assert "password" not in d
    for coll in ["users", "user_profiles", "user_preferences"]:
        assert mdb[coll].count_documents({"$or": [{"password": {"$exists": True}}, {"password_hash": PW}]}) == 0
    idx = mdb.users.index_information()
    assert any(v.get("unique") and v["key"] == [("email", 1)] for v in idx.values())


# Logout cookie cleared; cookie flags
def test_cookie_flags_and_logout():
    s = requests.Session()
    email = f"test_{uuid.uuid4().hex[:8]}@example.com"
    r = s.post(f"{API}/auth/register", json={"full_name": "TEST_C", "email": email, "password": PW, "confirm_password": PW})
    CREATED.append(r.json()["user"]["id"])
    sc = r.headers["set-cookie"].lower()
    # note: preview ingress rewrites SameSite=Lax -> None; Partitioned (app sets lax)
    assert "httponly" in sc and "secure" in sc and "samesite=" in sc
    lo = s.post(f"{API}/auth/logout")
    assert "vayu_session=" in lo.headers.get("set-cookie", "")
    assert s.get(f"{API}/auth/me").status_code == 401
    assert s.get(f"{API}/assistant/history").status_code == 401
