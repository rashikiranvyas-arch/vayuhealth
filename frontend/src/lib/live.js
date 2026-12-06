import { api } from "@/lib/api";

const TTL = 10 * 60 * 1000;
const cache = new Map();

const cached = (key, loader, force = false) => {
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < TTL) return hit.promise;
  const promise = loader().catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { at: Date.now(), promise });
  return promise;
};

export const fetchLocationData = (city, force = false) => cached(`loc:${city.id}`, () => api.get(`/environment/location?lat=${city.lat}&lng=${city.lng}`), force);

export const fetchHistory = (city) => cached(`hist:${city.id}`, () => api.get(`/environment/history?lat=${city.lat}&lng=${city.lng}&days=30`));

export const fetchOverview = (cities) =>
  cached("overview", () => api.post("/environment/overview", { points: cities.map((c) => ({ id: c.id, lat: c.lat, lng: c.lng })) }));

export const clearLiveCache = () => cache.clear();
