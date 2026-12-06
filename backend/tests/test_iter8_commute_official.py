# Iteration 8: saved places (commute), geo search, official feed degradation, account deletion cleanup
import os
import uuid

import pytest
import requests
from pymongo import MongoClient

API = open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0].rstrip("/") + "/api"
PW = "Secret123"


def _env(key):
    for line in open("/app/backend/.env"):
        if line.startswith(key + "="):
            return line.split("=", 1)[1].strip().strip('"')


def user():
    s = requests.Session()
    email = f"test_it8_{uuid.uuid4().hex[:8]}@example.com"
    r = s.post(f"{API}/auth/register", json={"full_name": "TEST_It8", "email": email, "password": PW, "confirm_password": PW})
    assert r.status_code in (200, 201), r.text
    return s, email


# Places validation
class TestPlacesValidation:
    def test_unauth(self):
        assert requests.get(f"{API}/places").status_code == 401
        assert requests.put(f"{API}/places/home", json={"lat": 1, "lng": 1}).status_code == 401
        assert requests.delete(f"{API}/places/home").status_code == 401
        assert requests.get(f"{API}/geo/search?q=Bandra").status_code == 401

    def test_bad_inputs(self):
        s, _ = user()
        assert s.put(f"{API}/places/gym", json={"lat": 1, "lng": 1}).status_code == 422
        assert s.delete(f"{API}/places/gym").status_code == 422
        assert s.put(f"{API}/places/home", json={"lat": -91, "lng": 1}).status_code == 422
        assert s.put(f"{API}/places/home", json={"lat": 10, "lng": 181}).status_code == 422
        assert s.put(f"{API}/places/home", json={"lat": "x", "lng": 1}).status_code == 422
        assert s.put(f"{API}/places/home", json={"lng": 1}).status_code == 422
        assert s.put(f"{API}/places/home", json={"lat": 1, "lng": 1, "name": "x" * 121}).status_code == 422
        assert s.get(f"{API}/geo/search?q=ab").status_code == 422
        assert s.get(f"{API}/geo/search?q=" + "a" * 121).status_code == 422
        assert s.get(f"{API}/geo/search").status_code == 422

    def test_whitespace_name_falls_back_and_upsert_single_doc(self):
        s, _ = user()
        r = s.put(f"{API}/places/work", json={"lat": 28.6315, "lng": 77.2167, "name": "   "})
        assert r.status_code == 200
        assert r.json()["name"].strip()
        s.put(f"{API}/places/work", json={"lat": 28.6, "lng": 77.2, "name": "TEST_W2"})
        g = s.get(f"{API}/places").json()
        assert g["work"]["name"] == "TEST_W2" and g["home"] is None
        assert "_id" not in g["work"] and "user_id" not in g["work"]
        assert s.delete(f"{API}/places/home").status_code == 200  # deleting nonexistent is ok


# Geo search
def test_geo_search_results():
    s, _ = user()
    r = s.get(f"{API}/geo/search", params={"q": "Bandra Mumbai"})
    assert r.status_code == 200, r.text
    res = r.json()["results"]
    assert res and all(isinstance(x["lat"], float) and x["label"] for x in res)
    assert any(18.9 < x["lat"] < 19.3 for x in res)


# Official feed degradation
def test_viewport_official_not_configured():
    s, _ = user()
    r = s.get(f"{API}/stations/viewport", params={"south": 19.0, "west": 72.8, "north": 19.2, "east": 73.0}, timeout=60)
    assert r.status_code == 200
    d = r.json()
    assert d["official"] in ("not_configured", "error")
    assert d["status"] == "ok" and isinstance(d["stations"], list)
    assert all(not st.get("official") for st in d["stations"])


# Account deletion cleanup
def test_account_deletion_removes_places_in_mongo():
    s, email = user()
    s.put(f"{API}/places/home", json={"lat": 19.06, "lng": 72.83, "name": "TEST_H"})
    s.put(f"{API}/places/work", json={"lat": 28.63, "lng": 77.21, "name": "TEST_W"})
    db = MongoClient(_env("MONGO_URL"))[_env("DB_NAME")]
    u = db.users.find_one({"email": email})
    assert u is not None
    uid = u.get("id") or u.get("user_id") or str(u["_id"])
    assert db.saved_places.count_documents({"user_id": uid}) == 2
    r = s.request("DELETE", f"{API}/me", json={"password": PW})
    assert r.status_code in (200, 204), r.text
    assert db.saved_places.count_documents({"user_id": uid}) == 0
    assert requests.post(f"{API}/auth/login", json={"email": email, "password": PW}).status_code in (400, 401)
    assert s.get(f"{API}/places").status_code == 401
