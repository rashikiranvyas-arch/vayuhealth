import BOUNDARIES from "@/data/boundaries.json";

const box = (lat, lng, h = 0.025) => [lat - h, lng - h, lat + h, lng + h];
const L = (id, name, lat, lng, h) => ({ id, name, lat, lng, bbox: box(lat, lng, h) });

const RAW = {
  mumbai: [L("bandra", "Bandra West", 19.0596, 72.8295), L("andheri", "Andheri", 19.1136, 72.8697, 0.03), L("powai", "Powai", 19.1176, 72.906), L("colaba", "Colaba", 18.9067, 72.8147, 0.02), L("worli", "Worli", 19.0176, 72.8174, 0.02), L("borivali", "Borivali", 19.2307, 72.8567, 0.03)],
  delhi: [L("anand-vihar", "Anand Vihar", 28.6469, 77.3164), L("rk-puram", "R.K. Puram", 28.564, 77.181), L("dwarka", "Dwarka", 28.5921, 77.046, 0.03), L("ito", "ITO", 28.6289, 77.241, 0.02), L("rohini", "Rohini", 28.738, 77.082, 0.03), L("connaught-place", "Connaught Place", 28.6315, 77.2167, 0.015)],
  bengaluru: [L("whitefield", "Whitefield", 12.9698, 77.75, 0.03), L("koramangala", "Koramangala", 12.9352, 77.6245), L("peenya", "Peenya", 13.0285, 77.5197), L("jayanagar", "Jayanagar", 12.9308, 77.5838), L("hebbal", "Hebbal", 13.0358, 77.597)],
  chennai: [L("adyar", "Adyar", 13.0067, 80.2575), L("t-nagar", "T. Nagar", 13.0418, 80.2341, 0.02), L("manali", "Manali", 13.1667, 80.2606), L("velachery", "Velachery", 12.9815, 80.218)],
  kolkata: [L("salt-lake", "Salt Lake", 22.58, 88.415, 0.03), L("ballygunge", "Ballygunge", 22.5236, 88.365), L("jadavpur", "Jadavpur", 22.4992, 88.3711), L("howrah", "Howrah", 22.5958, 88.2636), L("victoria", "Victoria Memorial", 22.5448, 88.3426, 0.015)],
};

const pip = (lat, lng, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [y1, x1] = ring[i];
    const [y2, x2] = ring[j];
    if (y1 > lat !== y2 > lat && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
};

const outerRings = (b) => (b.multi ? b.positions.map((p) => p[0]) : [b.positions[0]]);

const withBoundary = (l) => {
  const b = BOUNDARIES[l.id];
  if (!b) return { ...l, boundary: null };
  const pts = outerRings(b).flat();
  const lats = pts.map((p) => p[0]);
  const lngs = pts.map((p) => p[1]);
  return { ...l, boundary: b, bbox: [Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)] };
};

export const LOCALITIES = Object.fromEntries(Object.entries(RAW).map(([k, v]) => [k, v.map(withBoundary)]));

export const inLocality = (loc, lat, lng) => (loc.boundary ? outerRings(loc.boundary).some((r) => pip(lat, lng, r)) : inBox(lat, lng, loc.bbox));

export const inBox = (lat, lng, [s, w, n, e]) => lat >= s && lat <= n && lng >= w && lng <= e;

export const distanceKm = (lat1, lng1, lat2, lng2) => {
  const p = Math.PI / 180;
  const x = Math.sin(((lat2 - lat1) * p) / 2) ** 2 + Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(((lng2 - lng1) * p) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(x));
};
