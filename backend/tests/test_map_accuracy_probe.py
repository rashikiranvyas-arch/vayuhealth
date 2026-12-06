# Independent probes for AQI map accuracy (iteration 4): viewport contract, stale labelling, independent CPCB recompute
import os, time, uuid, requests, pytest

BASE = open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0].rstrip("/")
API = f"{BASE}/api"
BOXES = {"bandra": (19.03, 72.80, 19.09, 72.86), "andheri": (19.08, 72.84, 19.14, 72.90), "powai": (19.09, 72.88, 19.15, 72.94),
         "colaba": (18.88, 72.79, 18.93, 72.84), "delhi": (28.45, 77.0, 28.85, 77.45), "bengaluru": (12.85, 77.5, 13.1, 77.75),
         "chennai": (12.95, 80.15, 13.2, 80.35), "kolkata": (22.45, 88.25, 22.7, 88.5)}
CENTRES = {"delhi": (28.6139, 77.209), "mumbai": (19.076, 72.8777), "bengaluru": (12.9716, 77.5946), "chennai": (13.0827, 80.2707), "kolkata": (22.5726, 88.3639)}

# Independent CPCB breakpoints (written from the spec, not imported from app code)
BP = {"pm25": [(0, 30, 0, 50), (31, 60, 51, 100), (61, 90, 101, 200), (91, 120, 201, 300), (121, 250, 301, 400), (251, 500, 401, 500)],
      "pm10": [(0, 50, 0, 50), (51, 100, 51, 100), (101, 250, 101, 200), (251, 350, 201, 300), (351, 430, 301, 400), (431, 800, 401, 500)],
      "no2": [(0, 40, 0, 50), (41, 80, 51, 100), (81, 180, 101, 200), (181, 280, 201, 300), (281, 400, 301, 400), (401, 800, 401, 500)],
      "so2": [(0, 40, 0, 50), (41, 80, 51, 100), (81, 380, 101, 200), (381, 800, 201, 300), (801, 1600, 301, 400), (1601, 2400, 401, 500)],
      "o3": [(0, 50, 0, 50), (51, 100, 51, 100), (101, 168, 101, 200), (169, 208, 201, 300), (209, 748, 301, 400), (749, 1000, 401, 500)],
      "co": [(0, 1.0, 0, 50), (1.1, 2.0, 51, 100), (2.1, 10, 101, 200), (10.1, 17, 201, 300), (17.1, 34, 301, 400), (34.1, 50, 401, 500)]}
WIN = {"pm25": 24, "pm10": 24, "no2": 24, "so2": 24, "o3": 8, "co": 8}


def si(p, c):
    if c is None:
        return None
    for i, (lo, hi, ilo, ihi) in enumerate(BP[p]):
        nxt = BP[p][i + 1][0] if i + 1 < len(BP[p]) else 1e9
        if c < nxt or c <= hi:
            c2 = min(max(c, lo), hi)
            return ilo + (c2 - lo) / (hi - lo) * (ihi - ilo)
    return 500


def recompute(hours, i):
    subs = {}
    for p, w in WIN.items():
        vals = [h.get(p) for h in hours[max(0, i - w + 1): i + 1]]
        ok = [v for v in vals if v is not None]
        if len(ok) >= (16 if w == 24 else 6):
            subs[p] = si(p, sum(ok) / len(ok))
    if len(subs) < 3 or not ({"pm25", "pm10"} & set(subs)):
        return None
    return max(subs.values())


@pytest.fixture(scope="module")
def s():
    x = requests.Session()
    r = x.post(f"{API}/auth/register", json={"full_name": "TEST_Probe", "email": f"test_probe_{uuid.uuid4().hex[:8]}@example.com", "password": "Secret123", "confirm_password": "Secret123"})
    assert r.status_code == 201
    return x


@pytest.mark.parametrize("name", list(BOXES))
def test_stale_label_matches_age(s, name):
    """A station labelled stale must actually be >180 min old (not just un-fetched)."""
    d = s.get(f"{API}/stations/viewport", params=dict(zip(("south", "west", "north", "east"), BOXES[name])), timeout=60).json()
    bad = [(st["name"], st["age_minutes"], st["warnings"]) for st in d["stations"] if st["status"] == "stale" and (st["age_minutes"] or 0) <= 180]
    print(name, d["counts"], len(d["stations"]))
    for st in d["stations"]:
        if st["status"] in ("stale", "no_data", "invalid"):
            assert st["aqi"] is None and st["aqi_provisional"] is None
        if st["aqi"] is None and st["status"] == "ok":
            assert any("/24 hourly observations collected" in w for w in st["warnings"])
        assert st["age_minutes"] is not None or st["status"] == "no_data"
    assert not bad, f"fresh stations mislabelled stale: {bad[:3]}"


@pytest.mark.parametrize("city", list(CENTRES))
def test_independent_recompute_location(s, city):
    lat, lng = CENTRES[city]
    loc = s.get(f"{API}/environment/location", params={"lat": lat, "lng": lng}, timeout=60).json()
    hours = loc["hours"]
    now = time.time() * 1000
    cur = max(i for i, h in enumerate(hours) if h["ts"] <= now)
    assert all(h["aqi"] is None for h in hours[:15]), "AQI present before 16 valid hours"
    exp = recompute(hours, cur)
    assert exp is not None and abs(round(exp) - hours[cur]["aqi"]) <= 1, (exp, hours[cur]["aqi"])
    sm = loc["summary"]
    if sm["source"] == "model":
        assert sm["kind"] == "modelled" and "not official" in sm["standard"] and sm["aqi"] == hours[cur]["aqi"]
    print(city, sm["source"], sm["aqi"], "station:", (loc["station"] or {}).get("name"), (loc["station"] or {}).get("aqi_provisional"))


def test_viewport_span_limit(s):
    assert s.get(f"{API}/stations/viewport", params={"south": 20, "west": 72, "north": 26.5, "east": 73}).status_code == 422
    assert requests.get(f"{API}/environment/model-grid", params={"south": 18.9, "west": 72.7, "north": 19.3, "east": 73.0}).status_code == 401
