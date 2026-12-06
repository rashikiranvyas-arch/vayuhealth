import { api } from "@/lib/api";

const TTL = 10 * 60 * 1000;
const cache = new Map();

const ck = (c) => `${c.id}:${c.lat.toFixed(2)},${c.lng.toFixed(2)}`;

const cached = (key, loader, force = false) => {
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < TTL) return hit.promise;
  const promise = loader().catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { at: Date.now(), promise });
  return promise;
};

export const fetchLocationData = (city, force = false) => cached(`loc:${ck(city)}`, () => api.get(`/environment/location?lat=${city.lat}&lng=${city.lng}`), force);

export const fetchHistory = (city) => cached(`hist:${ck(city)}`, () => api.get(`/environment/history?lat=${city.lat}&lng=${city.lng}&days=30`));

export const fetchOverview = (cities) =>
  cached("overview", () => api.post("/environment/overview", { points: cities.map((c) => ({ id: c.id, lat: c.lat, lng: c.lng })) }));

export const clearLiveCache = () => cache.clear();

const bboxKey = ([s, w, n, e]) => [Math.floor(s * 10) / 10, Math.floor(w * 10) / 10, Math.ceil(n * 10) / 10, Math.ceil(e * 10) / 10];

export const fetchStations = (bbox) => {
  const [s, w, n, e] = bboxKey(bbox);
  return cached(`st:${s},${w},${n},${e}`, () => api.get(`/stations/viewport?south=${s}&west=${w}&north=${n}&east=${e}`));
};

export const fetchModelGrid = (bbox) => {
  const [s, w, n, e] = bboxKey(bbox);
  return cached(`grid:${s},${w},${n},${e}`, () => api.get(`/environment/model-grid?south=${s}&west=${w}&north=${n}&east=${e}`));
};
