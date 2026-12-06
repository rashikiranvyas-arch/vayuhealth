"""One-off: fetch OpenStreetMap polygons for localities via Nominatim and keep only validated matches."""
import json, math, re, sys, time
import requests

H = {"User-Agent": "VayuHealth/1.0 (locality boundary build)"}
SRC = open("/app/frontend/src/data/localities.js").read()
CITY_NAMES = {"mumbai": "Mumbai", "delhi": "Delhi", "bengaluru": "Bengaluru", "chennai": "Chennai", "kolkata": "Kolkata"}
QUERY = {"bandra": "Bandra West", "andheri": "Andheri West", "rk-puram": "R K Puram", "ito": "ITO", "t-nagar": "T Nagar", "salt-lake": "Bidhannagar", "victoria": "Victoria Memorial"}
OK_TYPES = {"administrative", "suburb", "neighbourhood", "quarter", "city_district", "village", "town", "residential", "city"}


def locs():
    out = []
    for city, body in re.findall(r"(\w+): \[(.*?)\],\n", SRC, re.S):
        for m in re.finditer(r'L\("([^"]+)", "([^"]+)", ([\d.]+), ([\d.]+)', body):
            out.append((city, m.group(1), m.group(2), float(m.group(3)), float(m.group(4))))
    return out


def km(a, b, c, d):
    p = math.pi / 180
    x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(x))


def pip(lat, lng, ring):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        (y1, x1), (y2, x2) = ring[i], ring[j]
        if (y1 > lat) != (y2 > lat) and lng < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
            inside = not inside
        j = i
    return inside


def simplify(pts, tol):
    if len(pts) < 4:
        return pts
    a, b = pts[0], pts[-1]
    dmax, idx = 0, 0
    for i in range(1, len(pts) - 1):
        p = pts[i]
        dx, dy = b[0] - a[0], b[1] - a[1]
        n = (dx * dx + dy * dy) ** 0.5 or 1e-12
        d = abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / n
        if d > dmax:
            dmax, idx = d, i
    if dmax > tol:
        return simplify(pts[: idx + 1], tol)[:-1] + simplify(pts[idx:], tol)
    return [a, b]


def ring_ll(r):
    pts = [(round(y, 5), round(x, 5)) for x, y in r]
    s = simplify(pts, 0.0003)
    return s if len(s) >= 4 else pts


def polys(g):
    return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]


def valid(res, lat, lng):
    g = res.get("geojson") or {}
    if g.get("type") not in ("Polygon", "MultiPolygon") or res.get("type") not in OK_TYPES or res.get("category") not in ("boundary", "place"):
        return None
    ps = polys(g)
    outers = [[(y, x) for x, y in p[0]] for p in ps]
    xs = [x for o in outers for _, x in o]; ys = [y for o in outers for y, _ in o]
    if max(ys) - min(ys) > 0.25 or max(xs) - min(xs) > 0.25:
        return None
    cy, cx = (max(ys) + min(ys)) / 2, (max(xs) + min(xs)) / 2
    contains = any(pip(lat, lng, o) for o in outers)
    if not contains and km(lat, lng, cy, cx) > 2.5:
        return None
    return ps, contains


def main():
    out = {}
    for city, lid, name, lat, lng in locs():
        q = f"{QUERY.get(lid, name)}, {CITY_NAMES[city]}"
        found = None
        for extra in ({"layer": "address"}, {}):
            try:
                r = requests.get("https://nominatim.openstreetmap.org/search", params={"q": q, "format": "jsonv2", "polygon_geojson": 1, "limit": 8, "countrycodes": "in", **extra}, headers=H, timeout=25).json()
            except Exception as e:
                print("ERR", q, e); r = []
            time.sleep(1.2)
            for res in r:
                v = valid(res, lat, lng)
                if v and (found is None or (v[1] and not found[1][1])):
                    found = (res, v)
            if found:
                break
        if not found:
            print("none ", lid, q); continue
        res, (ps, contains) = found
        pos = [[ring_ll(r) for r in p] for p in ps]
        out[lid] = {"positions": pos[0] if len(pos) == 1 else [[p[0]] for p in pos], "multi": len(pos) > 1, "osm": f"{res['osm_type']}/{res['osm_id']}", "match": res["display_name"][:90], "contains_centre": contains}
        print("ok   ", lid, res["type"], res["osm_type"], res["osm_id"], "contains" if contains else "near", len(json.dumps(out[lid])))
    json.dump(out, open("/app/frontend/src/data/boundaries.json", "w"), separators=(",", ":"))
    print("saved", len(out))

main()
