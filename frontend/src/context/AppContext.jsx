import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { fetchHistory, fetchLocationData, fetchOverview } from "@/lib/live";
import { CITIES, DEFAULT_CITY_ID, getCity } from "@/data/cities";
import { distanceKm } from "@/data/localities";
import { useGeolocation } from "@/lib/useGeolocation";
import { applyStation, buildDaily, buildLive, computeAqi, getDailySeries, getCurrent, getForecast72, getHistory24, getRisk } from "@/data/aqi";

const DEFAULT_PROFILE = {
  display_name: "", email: "", phone: "", country: "India", state: "", city: "",
  age_group: "adult", conditions: [], activity_level: "moderate", home_city: DEFAULT_CITY_ID,
  alerts: { aqi_threshold: 150, pm25_threshold: 60, channels: { email: true, push: true, sms: false, whatsapp: false }, daily_digest: true },
  settings: { temp_unit: "C", aqi_standard: "NAQI", default_city: DEFAULT_CITY_ID, language: "en" },
};

const compose = (p, pr) => ({
  display_name: p.full_name, email: p.email, phone: p.phone || "", country: p.country || "", state: p.state || "", city: p.city || "",
  home_city: p.preferred_location, age_group: p.age_group, conditions: p.conditions, activity_level: p.activity_level,
  alerts: pr.notifications,
  settings: { temp_unit: pr.temp_unit, aqi_standard: pr.aqi_unit, default_city: p.preferred_location, language: pr.language },
});

const REFRESH_MS = 15 * 60 * 1000;

const timeLabel = (t) => (t ? new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

const describe = (status, live) => {
  if (status === "locating") return { mode: "loading", badge: "Detecting location", notice: "Detecting your location… placeholder demonstration values are shown until it is found.", line: "Detecting your location…" };
  if (status === "loading") return { mode: "loading", badge: "Loading live data", notice: "Loading live environmental data. Demonstration values are shown until it arrives.", line: "Loading live environmental data…" };
  const d = live?.data;
  const sum = d?.summary;
  const st = d?.station;
  const stNote = st?.latest
    ? ` Nearest station: ${st.name} (${st.distance_km} km, ${st.provider || "provider unknown"} via WAQI, observed ${timeLabel(st.observed_at)}); its latest-hour PM2.5 is shown.${st.aqi == null ? ` Official station AQI unavailable (${st.hours_collected}/24 h collected).` : ""}`
    : d?.status?.station === "no_station" ? " No station with fresh data within 25 km." : "";
  if (sum?.source === "station") {
    return { mode: "live", badge: "Live · station AQI", notice: `Observed CPCB-standard AQI computed from ${sum.station} (${sum.provider}, via ${sum.via || "WAQI relay"}), observed ${timeLabel(sum.timestamp)}.${stNote} Weather and forecast: Open-Meteo.`, line: "Observed station AQI · CPCB method" };
  }
  if (live?.hasAir && live?.hasWeather) {
    return { mode: "live", badge: "Live · model data", notice: `AQI is MODELLED: CPCB method applied to Open-Meteo CAMS model 24h/8h averages (grid ≈ ${d.model?.resolution_deg}° / ~44 km), valid ${timeLabel(sum?.timestamp)}. Not an official or station reading.${stNote}`, line: "Modelled AQI (CPCB method) · Open-Meteo" };
  }
  if (live?.hasAir || live?.hasWeather) {
    return { mode: "partial", badge: "Partly live", notice: `Only ${live.hasAir ? "air quality" : "weather"} data could be loaded live; the rest is demonstration data.`, line: "Partly live · some values are demonstration data" };
  }
  return { mode: "demo", badge: "Demo data", notice: "Live data providers are unavailable right now. Values shown are realistic demonstration data, not live readings.", line: "Live providers unavailable · showing demonstration data" };
};

const ALIAS = { bangalore: "bengaluru", bombay: "mumbai", madras: "chennai", calcutta: "kolkata", gurgaon: "gurugram", delhi: "delhi" };
const cityKey = (t) => {
  const k = (t || "").toLowerCase().replace(/^(new|greater)\s+/, "").replace(/\s+(city|district|municipal corporation)$/, "").replace(/[^a-z]/g, "");
  return ALIAS[k] || k;
};

const slug = (t) => (t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");

const gpsCity = (pl, previous) => {
  const near = CITIES.reduce((b, c) => (distanceKm(pl.lat, pl.lng, c.lat, c.lng) < distanceKm(pl.lat, pl.lng, b.lat, b.lng) ? c : b), CITIES[0]);
  const nearKm = distanceKm(pl.lat, pl.lng, near.lat, near.lng);
  const name = pl.locality && pl.city ? `${pl.locality}, ${pl.city}` : pl.city || pl.locality || `${pl.lat.toFixed(2)}°, ${pl.lng.toFixed(2)}°`;
  return {
    ...near, id: `gps:${slug(name)}`, name, region: pl.state || pl.country || "", country: pl.country_code || "", lat: pl.lat, lng: pl.lng,
    nearId: nearKm <= 50 ? near.id : null, isGps: true, previous, shortName: pl.city || pl.locality || name, cityKey: cityKey(pl.city || pl.locality || name),
  };
};

const LOCATING = { ...CITIES[0], id: "locating", name: "Detecting your location…", region: "", locating: true };

const Ctx = createContext(null);
export const useVayu = () => useContext(Ctx);

export const AppProvider = ({ children }) => {
  const { user, setUser } = useAuth();
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [profileReady, setProfileReady] = useState(false);
  const [cityId, setCityIdState] = useState(() => localStorage.getItem("vh_city") || null);
  const [liveState, setLiveState] = useState({ status: "loading", data: null, cityId: null });
  const [historyState, setHistoryState] = useState({ cityId: null, days: [] });
  const [overview, setOverview] = useState(null);
  const geo = useGeolocation();

  useEffect(() => {
    let alive = true;
    Promise.all([api.get("/me/profile"), api.get("/me/preferences")])
      .then(([p, pr]) => {
        if (!alive) return;
        const c = compose(p, pr);
        setProfile(c);
        setCityIdState((cur) => cur || c.home_city);
      })
      .catch(() => alive && setCityIdState((cur) => cur || DEFAULT_CITY_ID))
      .finally(() => alive && setProfileReady(true));
    return () => { alive = false; };
  }, []);

  const { disable: geoDisable } = geo;
  const setCityId = useCallback((id) => {
    if (String(id).startsWith("gps:")) return;
    localStorage.setItem("vh_city", id);
    setCityIdState(id);
    geoDisable();
  }, [geoDisable]);

  const saveProfile = useCallback(
    async (next, message = "Saved") => {
      const name = (next.display_name || "").trim();
      try {
        const [p, pr] = await Promise.all([
          api.put("/me/profile", {
            ...(name.length >= 2 ? { full_name: name } : {}),
            phone: next.phone || "", country: next.country || "", state: next.state || "", city: next.city || "",
            preferred_location: next.home_city, age_group: next.age_group, conditions: next.conditions, activity_level: next.activity_level,
          }),
          api.put("/me/preferences", {
            temp_unit: next.settings.temp_unit, aqi_unit: next.settings.aqi_standard, language: next.settings.language || "en",
            notifications: next.alerts,
          }),
        ]);
        setProfile(compose(p, pr));
        setUser((u) => (u ? { ...u, full_name: p.full_name } : u));
        toast.success(message);
        return true;
      } catch (e) {
        toast.error(e.message || "Could not save. Please try again.");
        return false;
      }
    },
    [setUser],
  );

  const placeKey = geo.place ? `${geo.place.lat},${geo.place.lng},${geo.place.locality},${geo.place.city}` : "";
  const lastKey = geo.last ? `${geo.last.lat},${geo.last.lng}` : "";
  const city = useMemo(() => {
    if (geo.mode === "auto") {
      if (geo.place) return gpsCity(geo.place, false);
      if (["idle", "requesting"].includes(geo.status) || (geo.status === "active" && !geo.place)) return LOCATING;
      if (geo.last && geo.status !== "denied") return gpsCity({ ...geo.last.place, lat: geo.last.lat, lng: geo.last.lng }, true);
    }
    return getCity(cityId || DEFAULT_CITY_ID);
  }, [geo.mode, geo.status, placeKey, lastKey, cityId]); // eslint-disable-line react-hooks/exhaustive-deps
  const source = city.locating ? "locating" : city.previous ? "previous" : city.isGps ? "gps" : "manual";

  useEffect(() => {
    if (city.locating) return undefined;
    let alive = true;
    setLiveState((prev) => (prev.cityId === city.id ? prev : { status: "loading", data: null, cityId: city.id }));
    fetchLocationData(city)
      .then((data) => alive && setLiveState({ status: "ready", data, cityId: city.id }))
      .catch(() => alive && setLiveState({ status: "error", data: null, cityId: city.id }));
    return () => { alive = false; };
  }, [city]);

  useEffect(() => {
    if (city.locating) return undefined;
    const id = setInterval(() => {
      fetchLocationData(city, true)
        .then((data) => setLiveState({ status: "ready", data, cityId: city.id }))
        .catch(() => {});
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, [city]);

  useEffect(() => {
    if (city.locating) return undefined;
    let alive = true;
    fetchHistory(city)
      .then((r) => alive && setHistoryState({ cityId: city.id, days: r.status === "ok" ? r.days : [] }))
      .catch(() => alive && setHistoryState({ cityId: city.id, days: [] }));
    return () => { alive = false; };
  }, [city]);

  useEffect(() => {
    let alive = true;
    fetchOverview(CITIES).then((o) => alive && o.status === "ok" && setOverview(o.points)).catch(() => {});
    return () => { alive = false; };
  }, []);

  const value = useMemo(() => {
    const ls = liveState.cityId === city.id ? liveState : { status: "loading", data: null };
    const hours = ls.data?.hours || [];
    const live = hours.length ? buildLive(city, hours) : null;
    const usable = live && (live.hasAir || live.hasWeather) ? live : null;
    let current = usable ? usable.current : getCurrent(city);
    const station = ls.data?.station?.latest ? ls.data.station : null;
    if (usable && station) current = applyStation(current, station);
    if (usable && ls.data?.summary?.source === "station") current = { ...current, aqi: ls.data.summary.aqi };
    const dataStatus = describe(city.locating ? "locating" : ls.status, usable ? { ...usable, data: ls.data } : null);
    const cityNow = (c) => {
      const o = overview?.[c.id];
      if (o) return { ...getCurrent(c), pm25: Math.round(o.pm25), pm10: Math.round(o.pm10), aqi: o.aqi, live: true, source: o.source, kind: o.kind, provider: o.provider, timestamp: o.timestamp };
      return { ...getCurrent(c), aqi: null, live: false };
    };
    const histRows = historyState.cityId === city.id ? historyState.days : [];
    const getDaily = (n) => (histRows.length >= Math.min(n, 5) ? { data: buildDaily(histRows, n), live: true } : { data: getDailySeries(city, n), live: false });
    return {
      getDaily, city, cityId: city.id, setCityId, profile, profileReady, saveProfile, user, current,
      history24: usable ? usable.history24 : getHistory24(city),
      forecast: usable && usable.forecast.length >= 24 ? usable.forecast : getForecast72(city),
      risk: getRisk(current.aqi, profile),
      dataStatus, summary: ls.data?.summary || null, station, cityNow, overviewLive: !!overview,
      location: { source, mode: geo.mode, status: geo.status, place: geo.place, last: geo.last, accuracy: geo.place?.accuracy, enable: geo.enable, disable: geo.disable, homeCity: getCity(cityId || DEFAULT_CITY_ID) },
    };
  }, [city, source, geo.mode, geo.status, geo.place, geo.last, geo.enable, geo.disable, cityId, liveState, historyState, overview, setCityId, profile, profileReady, saveProfile, user]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export const firstName = (user, profile) => (profile?.display_name || user?.full_name || "there").split(" ")[0];
