# VayuHealth API tests: auth guard, profile CRUD, assistant chat/history (Clerk JWT via /app/tests/mk_ticket.py)
import os
import subprocess
import json
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
BASE_URL = BASE_URL.rstrip("/")


@pytest.fixture(scope="module")
def jwt_token():
    out = subprocess.run(["python3", "/app/tests/mk_ticket.py"], capture_output=True, text=True, timeout=60).stdout
    for line in out.splitlines():
        if line.startswith("JWT "):
            return line.split(" ", 1)[1].strip()
    pytest.skip("could not mint JWT")


@pytest.fixture(scope="module")
def auth(jwt_token):
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {jwt_token}"})
    return s


# Health
def test_root():
    r = requests.get(f"{BASE_URL}/api/")
    assert r.status_code == 200 and r.json()["data_mode"] == "demonstration"


def test_clerk_config():
    r = requests.get(f"{BASE_URL}/api/clerk/config")
    assert r.status_code == 200 and r.json()["enabled"] is True


# Auth guard
@pytest.mark.parametrize("method,path", [("get", "/api/profile"), ("put", "/api/profile"),
                                         ("get", "/api/assistant/history"), ("delete", "/api/assistant/history"),
                                         ("post", "/api/assistant/chat")])
def test_unauth_401(method, path):
    r = getattr(requests, method)(f"{BASE_URL}{path}", json={"message": "hi"} if method in ("put", "post") else None)
    assert r.status_code == 401, r.text


def test_bad_token_401():
    r = requests.get(f"{BASE_URL}/api/profile", headers={"Authorization": "Bearer garbage"})
    assert r.status_code == 401


# Profile
def test_profile_roundtrip(auth):
    orig = auth.get(f"{BASE_URL}/api/profile")
    assert orig.status_code == 200
    original = orig.json()
    assert "alerts" in original and "settings" in original
    try:
        body = dict(original)
        body.update({"display_name": "TEST_Name", "conditions": ["asthma"], "age_group": "senior"})
        body["alerts"] = {**original["alerts"], "aqi_threshold": 210}
        r = auth.put(f"{BASE_URL}/api/profile", json=body)
        assert r.status_code == 200 and r.json()["display_name"] == "TEST_Name"
        g = auth.get(f"{BASE_URL}/api/profile").json()
        assert g["display_name"] == "TEST_Name" and g["conditions"] == ["asthma"]
        assert g["alerts"]["aqi_threshold"] == 210 and g["age_group"] == "senior"
        assert "_id" not in g and "user_id" not in g
    finally:
        auth.put(f"{BASE_URL}/api/profile", json=original)


def test_profile_validation(auth):
    r = auth.put(f"{BASE_URL}/api/profile", json={"alerts": {"aqi_threshold": 9999}})
    assert r.status_code == 422
    r = auth.put(f"{BASE_URL}/api/profile", json={"display_name": "x" * 100})
    assert r.status_code == 422


# Assistant
def test_chat_validation(auth):
    assert auth.post(f"{BASE_URL}/api/assistant/chat", json={"message": ""}).status_code == 422


def test_chat_stream_and_history(auth):
    r = auth.post(f"{BASE_URL}/api/assistant/chat", json={"message": "TEST_ In one sentence, is AQI 180 safe for a run?",
                                                          "context": {"location": "Delhi", "aqi": 180}},
                  stream=True, timeout=120)
    assert r.status_code == 200
    assert "text/event-stream" in r.headers.get("content-type", "")
    text, done, err = "", False, None
    for line in r.iter_lines(decode_unicode=True):
        if not line or not line.startswith("data:"):
            continue
        p = line[5:].strip()
        if p == "[DONE]":
            done = True
            break
        ev = json.loads(p)
        if "error" in ev:
            err = ev["error"]
        text += ev.get("delta", "")
    assert done and err is None and len(text) > 10, f"err={err} text={text!r}"
    h = auth.get(f"{BASE_URL}/api/assistant/history").json()
    assert h[-1]["role"] == "assistant" and h[-2]["role"] == "user"
    assert h[-2]["content"].startswith("TEST_")
