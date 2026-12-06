import time
from datetime import datetime, timedelta, timezone

import official
import stations

IST = timezone(timedelta(hours=5, minutes=30))
NOW = time.time()


def rec(station, pid, avg, when, lat="28.63", lng="77.22", mn="1", mx="9"):
    return {"station": station, "city": "Delhi", "state": "Delhi", "latitude": lat, "longitude": lng, "pollutant_id": pid, "pollutant_min": mn, "pollutant_max": mx, "pollutant_avg": avg, "last_update": when}


def stamp(minutes_ago):
    return (datetime.fromtimestamp(NOW - minutes_ago * 60, IST)).strftime("%d-%m-%Y %H:%M:%S")


def sample(minutes_ago=30, pm25="120", pm10="200", extra=True):
    r = [rec("ITO, Delhi - CPCB", "PM2.5", pm25, stamp(minutes_ago)), rec("ITO, Delhi - CPCB", "PM10", pm10, stamp(minutes_ago)), rec("ITO, Delhi - CPCB", "NO2", "50", stamp(minutes_ago))]
    if extra:
        r += [rec("ITO, Delhi - CPCB", "OZONE", "NA", stamp(minutes_ago)), rec("Bad, Nowhere", "PM10", "10", stamp(1), lat="0", lng="0")]
    return r


def test_time_is_parsed_as_ist():
    t = official.parse_time("06-12-2026 17:30:00")
    assert datetime.fromtimestamp(t, timezone.utc).isoformat().startswith("2026-12-06T12:00:00")


def test_grouping_drops_bad_coords_and_na_values():
    st = official.group_records(sample())
    assert len(st) == 1 and set(st[0]["pollutants"]) == {"pm25", "pm10", "no2"}


def test_fresh_station_gets_cpcb_aqi_and_labels():
    r = official.build_reading(official.group_records(sample())[0], NOW)
    assert r["status"] == "ok" and r["aqi"] is not None
    assert r["official"] and r["kind"] == "observed" and "data.gov.in" in r["source_via"] and r["provider"].startswith("Central Pollution")
    assert 25 <= r["age_minutes"] <= 35


def test_stale_future_and_incomplete_are_not_valued():
    stale = official.build_reading(official.group_records(sample(minutes_ago=400))[0], NOW)
    assert stale["status"] == "stale" and stale["aqi"] is None
    future = official.build_reading(official.group_records(sample(minutes_ago=-300))[0], NOW)
    assert future["status"] == "invalid" and future["aqi"] is None
    few = official.group_records([rec("S", "PM10", "100", stamp(10)), rec("S", "NO2", "20", stamp(10))])[0]
    r = official.build_reading(few, NOW)
    assert r["status"] == "ok" and r["aqi"] is None and r["warnings"]
    inconsistent = official.build_reading(official.group_records(sample(pm25="300", pm10="100"))[0], NOW)
    assert inconsistent["status"] == "invalid"


def test_merge_prefers_official_over_nearby_waqi():
    off = [{"lat": 28.63, "lng": 77.22}]
    waqi = [{"lat": 28.6301, "lng": 77.2201, "uid": 1}, {"lat": 28.7, "lng": 77.3, "uid": 2}]
    out = official.merge_with_waqi(off, waqi, stations.haversine_km)
    assert [o.get("uid") for o in out] == [None, 2]
