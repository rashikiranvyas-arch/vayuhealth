import uuid
import requests
import geo

API = open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0] + "/api"


def test_parse_address_prefers_neighbourhood_over_ward():
    out = geo.parse_address({"address": {"suburb": "H/W Ward", "neighbourhood": "Pali Hill", "city": "Mumbai", "state": "Maharashtra", "country": "India", "country_code": "in"}})
    assert (out["locality"], out["city"], out["state"], out["country_code"]) == ("Pali Hill", "Mumbai", "Maharashtra", "IN")
    out = geo.parse_address({"address": {"suburb": "H/W Ward", "town": "Foo", "state": "X"}})
    assert out["locality"] == "H/W Ward" and out["city"] == "Foo"


def test_reverse_requires_auth_and_validates():
    assert requests.get(f"{API}/geo/reverse?lat=19&lng=72").status_code == 401
    s = requests.Session()
    pw = "Secret123"
    s.post(f"{API}/auth/register", json={"full_name": "Geo T", "email": f"geo_{uuid.uuid4().hex[:6]}@example.com", "password": pw, "confirm_password": pw})
    assert s.get(f"{API}/geo/reverse?lat=99&lng=72").status_code == 422
    r = s.get(f"{API}/geo/reverse?lat=28.6315&lng=77.2167")
    assert r.status_code == 200 and r.json()["city"] == "New Delhi" and r.json()["country_code"] == "IN"
