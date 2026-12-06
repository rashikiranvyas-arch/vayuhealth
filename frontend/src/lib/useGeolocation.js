import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { distanceKm } from "@/data/localities";

const MODE_KEY = "vh_loc_mode";
const LAST_KEY = "vh_last_loc";
export const MOVE_KM = 1;

const readLast = () => {
  try { return JSON.parse(localStorage.getItem(LAST_KEY)) || null; } catch { return null; }
};

export const useGeolocation = () => {
  const [mode, setMode] = useState(() => (localStorage.getItem(MODE_KEY) === "manual" ? "manual" : "auto"));
  const [status, setStatus] = useState("idle");
  const [pos, setPos] = useState(null);
  const [place, setPlace] = useState(null);
  const [last, setLast] = useState(readLast);
  const watchId = useRef(null);
  const anchor = useRef(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const stopWatch = useCallback(() => {
    if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
  }, []);

  const startWatch = useCallback(() => {
    if (!("geolocation" in navigator)) { setStatus("unsupported"); return; }
    stopWatch();
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        const next = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy || 0), at: p.timestamp };
        if (anchor.current && distanceKm(anchor.current.lat, anchor.current.lng, next.lat, next.lng) < MOVE_KM) { setStatus("active"); return; }
        anchor.current = next;
        setPos(next);
        setStatus("active");
      },
      (err) => {
        if (err.code === 1) { stopWatch(); setStatus("denied"); }
        else setStatus(err.code === 3 ? "timeout" : "unavailable");
      },
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 },
    );
  }, [stopWatch]);

  useEffect(() => {
    if (mode !== "auto") return undefined;
    setStatus("requesting");
    startWatch();
    const onVis = () => {
      if (document.hidden) stopWatch();
      else if (modeRef.current === "auto" && watchId.current == null) startWatch();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); stopWatch(); };
  }, [mode, startWatch, stopWatch]);

  useEffect(() => {
    if (!pos) return undefined;
    let alive = true;
    api.get(`/geo/reverse?lat=${pos.lat.toFixed(4)}&lng=${pos.lng.toFixed(4)}`)
      .then((g) => alive && setPlace({ ...g, lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, at: pos.at, resolved: true }))
      .catch(() => alive && setPlace({ locality: null, city: null, state: null, country: null, country_code: null, lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, at: pos.at, resolved: false }));
    return () => { alive = false; };
  }, [pos]);

  useEffect(() => {
    if (!place || mode !== "auto") return;
    const saved = { lat: +place.lat.toFixed(3), lng: +place.lng.toFixed(3), place: { locality: place.locality, city: place.city, state: place.state, country: place.country, country_code: place.country_code }, at: place.at };
    localStorage.setItem(LAST_KEY, JSON.stringify(saved));
    setLast(saved);
  }, [place, mode]);

  const disable = useCallback(() => {
    stopWatch();
    localStorage.setItem(MODE_KEY, "manual");
    localStorage.removeItem(LAST_KEY);
    anchor.current = null;
    setMode("manual"); setStatus("idle"); setPos(null); setPlace(null); setLast(null);
  }, [stopWatch]);

  const enable = useCallback(() => {
    localStorage.setItem(MODE_KEY, "auto");
    if (modeRef.current === "auto") { setStatus("requesting"); startWatch(); } else setMode("auto");
  }, [startWatch]);

  return { mode, status, pos, place, last, enable, disable };
};
