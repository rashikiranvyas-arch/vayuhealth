"""CPCB National AQI (NAQI) methodology: sub-index per pollutant, AQI = max sub-index.
Eligibility: at least 3 pollutants with valid averages, at least one of them PM2.5 or PM10.
Averaging: PM2.5, PM10, NO2, SO2 = 24h mean (>=16 valid hourly values); CO, O3 = 8h mean (>=6 of 8)."""

from typing import Optional

BANDS = [(0, 50, "Good"), (51, 100, "Satisfactory"), (101, 200, "Moderate"), (201, 300, "Poor"), (301, 400, "Very Poor"), (401, 500, "Severe")]

# (conc_lo, conc_hi, idx_lo, idx_hi); units: ug/m3, CO mg/m3
BREAKPOINTS = {
    "pm25": [(0, 30, 0, 50), (31, 60, 51, 100), (61, 90, 101, 200), (91, 120, 201, 300), (121, 250, 301, 400), (251, 500, 401, 500)],
    "pm10": [(0, 50, 0, 50), (51, 100, 51, 100), (101, 250, 101, 200), (251, 350, 201, 300), (351, 430, 301, 400), (431, 800, 401, 500)],
    "no2": [(0, 40, 0, 50), (41, 80, 51, 100), (81, 180, 101, 200), (181, 280, 201, 300), (281, 400, 301, 400), (401, 800, 401, 500)],
    "so2": [(0, 40, 0, 50), (41, 80, 51, 100), (81, 380, 101, 200), (381, 800, 201, 300), (801, 1600, 301, 400), (1601, 2400, 401, 500)],
    "o3": [(0, 50, 0, 50), (51, 100, 51, 100), (101, 168, 101, 200), (169, 208, 201, 300), (209, 748, 301, 400), (749, 1000, 401, 500)],
    "co": [(0, 1.0, 0, 50), (1.1, 2.0, 51, 100), (2.1, 10, 101, 200), (10.1, 17, 201, 300), (17.1, 34, 301, 400), (34.1, 50, 401, 500)],
}
WINDOW = {"pm25": 24, "pm10": 24, "no2": 24, "so2": 24, "o3": 8, "co": 8}
MIN_VALID = {24: 16, 8: 6}
POLLUTANTS = tuple(BREAKPOINTS)


def band(aqi: Optional[float]) -> Optional[str]:
    if aqi is None:
        return None
    return next((n for lo, hi, n in BANDS if aqi <= hi), "Severe")


def sub_index(pollutant: str, conc: Optional[float]) -> Optional[int]:
    if conc is None or conc < 0:
        return None
    bps = BREAKPOINTS[pollutant]
    for i, (c_lo, c_hi, i_lo, i_hi) in enumerate(bps):
        nxt = bps[i + 1][0] if i + 1 < len(bps) else None
        if conc <= c_hi or (nxt is not None and conc < nxt):
            c = max(conc, c_lo)
            return round(i_lo + (min(c, c_hi) - c_lo) / (c_hi - c_lo) * (i_hi - i_lo))
    return 500


def compute_aqi(averages: dict) -> dict:
    """averages: pollutant -> valid averaged concentration (None if not eligible)."""
    subs = {p: sub_index(p, averages.get(p)) for p in POLLUTANTS}
    valid = {p: v for p, v in subs.items() if v is not None}
    if len(valid) < 3 or not ({"pm25", "pm10"} & set(valid)):
        return {"aqi": None, "category": None, "dominant": None, "sub_indices": valid,
                "reason": "CPCB needs >=3 pollutants with valid averages including PM2.5 or PM10"}
    dom = max(valid, key=valid.get)
    return {"aqi": valid[dom], "category": band(valid[dom]), "dominant": dom, "sub_indices": valid, "reason": None}


def window_average(values: list, pollutant: str) -> Optional[float]:
    """values: chronological hourly values (None = missing); averages the trailing window if enough are valid."""
    w = WINDOW[pollutant]
    tail = values[-w:]
    ok = [v for v in tail if v is not None]
    if len(ok) < MIN_VALID[w]:
        return None
    return sum(ok) / len(ok)


def rolling_series(hours: list[dict]) -> list[Optional[dict]]:
    """CPCB AQI for every hour of a contiguous hourly series using trailing windows."""
    out = []
    for i in range(len(hours)):
        avgs = {}
        for p in POLLUTANTS:
            window = [h.get(p) for h in hours[max(0, i - WINDOW[p] + 1): i + 1]]
            avgs[p] = window_average(window, p)
        res = compute_aqi(avgs)
        res["averages"] = {k: (round(v, 2) if v is not None else None) for k, v in avgs.items()}
        out.append(res)
    return out
