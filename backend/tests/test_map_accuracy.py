import time, uuid, requests, pytest, sys
sys.path.insert(0, "/app/backend")
import cpcb, stations

BASE = open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
API = f"{BASE}/api"
NOW = time.time()

BOXES = {  # south, west, north, east
    "bandra": (19.03, 72.80, 19.09, 72.86), "andheri": (19.08, 72.84, 19.14, 72.90), "powai": (19.09, 72.88, 19.15, 72.94),
    "colaba": (18.88, 72.79, 18.93, 72.84), "delhi": (28.45, 77.0, 28.85, 77.45), "bengaluru": (12.85, 77.5, 13.1, 77.75),
    "chennai": (12.95, 80.15, 13.2, 80.35), "kolkata": (22.45, 88.25, 22.7, 88.5)}
CENTRES = {"delhi": (28.6139, 77.209), "mumbai": (19.076, 72.8777), "bengaluru": (12.9716, 77.5946), "chennai": (13.0827, 80.2707), "kolkata": (22.5726, 88.3639)}


@pytest.fixture(scope="module")
def s():
    x = requests.Session()
    assert x.post(f"{API}/auth/register", json={"full_name": "Map QA", "email": f"q_{uuid.uuid4().hex[:8]}@example.com", "password": "Secret123", "confirm_password": "Secret123"}).status_code == 201
    return x


# ---- CPCB methodology (pure) ----
def test_subindex_breakpoints():
    assert cpcb.sub_index("pm25", 30) == 50 and cpcb.sub_index("pm25", 60) == 100 and cpcb.sub_index("pm25", 90) == 200
    assert cpcb.sub_index("pm10", 100) == 100 and cpcb.sub_index("pm10", 250) == 200 and cpcb.sub_index("no2", 80) == 100
    assert cpcb.sub_index("co", 2.0) == 100 and cpcb.sub_index("o3", 168) == 200 and cpcb.sub_index("so2", 380) == 200
    assert cpcb.sub_index("pm25", 1000) == 500 and cpcb.sub_index("pm25", -1) is None and cpcb.sub_index("pm25", None) is None


def test_eligibility_rules():
    assert cpcb.compute_aqi({"pm25": 80, "pm10": 100, "no2": 30})["aqi"] == 160 or cpcb.compute_aqi({"pm25": 80, "pm10": 100, "no2": 30})["aqi"] > 100
    assert cpcb.compute_aqi({"pm25": 80, "no2": 30})["aqi"] is None            # only 2 pollutants
    assert cpcb.compute_aqi({"no2": 30, "so2": 5, "o3": 20})["aqi"] is None    # no PM
    r = cpcb.compute_aqi({"pm25": 100, "pm10": 150, "no2": 50, "so2": 10, "o3": 40, "co": 1.0})
    assert r["aqi"] == 232 and r["dominant"] == "pm25" and r["category"] == "Poor"


def test_averaging_windows():
    assert cpcb.window_average([100.0] * 15 + [None] * 9, "pm25") is None       # 15 < 16 valid
    assert cpcb.window_average([100.0] * 16 + [None] * 8, "pm25") == 100.0
    assert cpcb.window_average([None] * 18 + [1.0] * 6, "co") == 1.0            # 8h window uses last 8 only (6 valid)
    assert cpcb.window_average([None] * 22 + [1.0, 1.0], "co") is None
    hours = [{"pm25": 100.0, "pm10": 150.0, "no2": 50.0, "so2": 10.0, "o3": 40.0, "co": 1.0} for _ in range(30)]
    series = cpcb.rolling_series(hours)
    assert series[10]["aqi"] is None and series[29]["aqi"] == 232                # no AQI before 16 valid hours


# ---- Station quality ----
def doc(uid, hour, vals, age_min=10):
    return {"uid": uid, "hour": hour, "observed_at": NOW - age_min * 60, "provider": "Test Board", "provider_url": None, "vals": vals}


ST = {"uid": 1, "lat": 19.0, "lng": 72.8, "name": "Bandra, Mumbai, India", "last_seen": NOW - 600}
GOOD = {"pm25": 80.0, "pm10": 120.0, "no2": 40.0, "so2": 8.0, "o3": 30.0, "co": 1.0}


def test_station_stale_and_missing():
    r = stations.build_reading(ST, [doc(1, int(NOW // 3600), GOOD, age_min=500)], NOW)
    assert r["status"] == "stale" and r["aqi"] is None and r["aqi_provisional"] is None and r["warnings"]
    r = stations.build_reading({**ST, "last_seen": None}, [], NOW)
    assert r["status"] == "no_data" and r["aqi"] is None
    r = stations.build_reading(ST, [doc(1, int(NOW // 3600), {k: None for k in GOOD})], NOW)
    assert r["status"] == "no_data"


def test_station_invalid_values():
    r = stations.build_reading(ST, [doc(1, int(NOW // 3600), {**GOOD, "pm25": 120.0, "pm10": 50.0})], NOW)
    assert r["status"] == "invalid" and r["aqi"] is None
    r = stations.build_reading(ST, [doc(1, int(NOW // 3600), {**GOOD, "pm25": 9000.0})], NOW)
    assert r["status"] == "invalid"


def test_official_vs_provisional():
    base = int(NOW // 3600)
    r = stations.build_reading(ST, [doc(1, base, GOOD)], NOW)
    assert r["status"] == "ok" and r["aqi"] is None and r["aqi_provisional"] is not None and r["hours_collected"] == 1
    docs = [doc(1, base - h, GOOD, age_min=10 + 60 * h) for h in range(0, 24)]
    r = stations.build_reading(ST, docs, NOW)
    assert r["aqi"] is not None and r["aqi"] == cpcb.compute_aqi(r["averages"])["aqi"] and r["aqi_provisional"] is None


def test_duplicates_and_conflicts():
    a = stations.build_reading(ST, [doc(1, int(NOW // 3600), GOOD)], NOW)
    dup = stations.build_reading({**ST, "uid": 2}, [doc(2, int(NOW // 3600), GOOD, age_min=30)], NOW)
    out = stations.flag_duplicates_and_conflicts([a, dup])
    assert len(out) == 1 and any("Duplicate" in w for w in out[0]["warnings"])
    b = stations.build_reading({**ST, "uid": 3, "lat": 19.005, "name": "Khar, Mumbai"}, [doc(3, int(NOW // 3600), {**GOOD, "pm25": 300.0, "pm10": 350.0})], NOW)
    c = stations.build_reading(ST, [doc(1, int(NOW // 3600), GOOD)], NOW)
    out = stations.flag_duplicates_and_conflicts([b, c])
    assert all(x["status"] == "conflict" for x in out) and all(x["warnings"] for x in out)


def test_invert_index_roundtrip_pm():
    assert stations.invert_index("pm25", 100) == 35.4 and stations.invert_index("pm10", 150) == 254
    assert stations.invert_index("pm25", -5) is None and stations.invert_index("pm25", 900) is None


# ---- API ----
def test_viewport_requires_auth_and_validates(s):
    assert requests.get(f"{API}/stations/viewport?south=28&west=77&north=29&east=78").status_code == 401
    assert s.get(f"{API}/stations/viewport?south=0&west=60&north=40&east=100").status_code == 422
    assert s.get(f"{API}/stations/viewport?south=29&west=77&north=28&east=78").status_code == 422
    assert s.get(f"{API}/environment/model-grid?south=0&west=60&north=40&east=100").status_code == 422


@pytest.mark.parametrize("name", list(BOXES))
def test_viewport_station_quality_contract(s, name):
    south, west, north, east = BOXES[name]
    d = s.get(f"{API}/stations/viewport?south={south}&west={west}&north={north}&east={east}").json()
    assert d["status"] == "ok"
    seen = set()
    for st in d["stations"]:
        assert st["uid"] not in seen
        seen.add(st["uid"])
        assert south - 0.11 <= st["lat"] <= north + 0.11 and west - 0.11 <= st["lng"] <= east + 0.11   # filtered to the viewport
        assert st["kind"] == "observed" and st["standard"].startswith("CPCB NAQI") and st["observed_at"] is not None or st["status"] == "no_data"
        if st["status"] == "stale":
            assert st["age_minutes"] > 180 and st["aqi"] is None and st["aqi_provisional"] is None
        if st["status"] in ("ok", "conflict"):
            assert st["age_minutes"] <= 180 and st["provider"] and st["latest"]
            if st["aqi"] is not None:
                assert st["hours_collected"] >= 16
            if st["aqi_provisional"] is not None:
                assert st["aqi"] is None
    print(name, d["counts"])


def test_model_grid_resolution_and_coverage(s):
    d = s.get(f"{API}/environment/model-grid?south=18.9&west=72.75&north=19.3&east=73.05").json()
    assert d["status"] == "ok" and d["kind"] == "modelled" and d["resolution_deg"] == 0.4 and "not official" in d["standard"]
    assert 4 <= len(d["cells"]) <= 12
    for c in d["cells"]:
        assert abs(c["lat"] / 0.4 - round(c["lat"] / 0.4)) < 1e-6 and abs(c["lng"] / 0.4 - round(c["lng"] / 0.4)) < 1e-6
        assert 0 <= c["aqi"] <= 500 and c["valid_time"]


@pytest.mark.parametrize("city", list(CENTRES))
def test_dashboard_overview_consistency(s, city):
    lat, lng = CENTRES[city]
    loc = s.get(f"{API}/environment/location?lat={lat}&lng={lng}").json()
    ov = s.post(f"{API}/environment/overview", json={"points": [{"id": city, "lat": lat, "lng": lng}]}).json()
    a, b = loc["summary"], ov["points"][city]
    assert a["aqi"] is not None and a["source"] == b["source"] and a["kind"] == b["kind"] and a["provider"] == b["provider"]
    assert abs(a["aqi"] - b["aqi"]) <= 1, (a, b)
    if a["source"] == "model":
        assert "not official" in a["standard"] and a["kind"] == "modelled"
    else:
        assert a["kind"] == "observed" and a["station"]


def test_parse_feed_uses_true_utc_time():
    feed = {"status": "ok", "data": {"time": {"v": 1796511600, "iso": "2026-12-05T23:00:00+05:30"}, "iaqi": {"pm25": {"v": 100}, "pm10": {"v": 80}},
                                     "attributions": [{"name": "Delhi Pollution Control Committee"}, {"name": "World Air Quality Index Project"}]}}
    p = stations.parse_feed(feed)
    assert p["observed_at"] == 1796491800   # 17:30 UTC, not the local-epoch 'v'
    assert p["provider"] == "Delhi Pollution Control Committee"


def test_future_timestamp_rejected_and_not_loaded():
    r = stations.build_reading(ST, [doc(1, int(NOW // 3600), GOOD, age_min=-300)], NOW)
    assert r["status"] == "invalid" and r["aqi"] is None and r["aqi_provisional"] is None
    r = stations.build_reading({**ST, "last_seen": NOW - 300}, [], NOW)
    assert r["status"] == "not_loaded" and r["aqi"] is None


def test_live_viewport_ages_never_negative(s):
    d = s.get(f"{API}/stations/viewport?south=28.45&west=77.0&north=28.85&east=77.45").json()
    for st in d["stations"]:
        if st["age_minutes"] is not None:
            assert st["age_minutes"] >= -5
        if st["status"] == "ok":
            assert st["age_minutes"] <= 180
