import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { Circle, CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import { Bar, BarChart, Cell, CartesianGrid, ResponsiveContainer, Tooltip as ChartTip, XAxis, YAxis } from "recharts";
import { ArrowLeftRight, Clock, Loader2, Navigation, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import { fetchLocationData } from "@/lib/live";
import { getBand } from "@/data/aqi";

const RISK = { high: { label: "High risk", color: "#dc2626" }, moderate: { label: "Moderate risk", color: "#f59e0b" }, safe: { label: "Safe", color: "#16a34a" }, unknown: { label: "Data unavailable", color: "#94a3b8" } };
const riskOf = (aqi) => (aqi == null ? "unknown" : aqi > 200 ? "high" : aqi > 100 ? "moderate" : "safe");

const flag = (bg, inner) => L.divIcon({ html: `<div style="width:30px;height:30px;border-radius:999px;background:${bg};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.45);display:grid;place-items:center">${inner}</div>`, className: "", iconSize: [30, 30], iconAnchor: [15, 15] });
const START = flag("#16a34a", '<span style="border-left:9px solid #fff;border-top:6px solid transparent;border-bottom:6px solid transparent;margin-left:3px"></span>');
const END = flag("#2563eb", '<span style="width:14px;height:14px;background:conic-gradient(#fff 25%,#1e3a8a 0 50%,#fff 0 75%,#1e3a8a 0);border-radius:2px"></span>');

const Fit = ({ coords }) => {
  const map = useMap();
  useEffect(() => { if (coords.length > 1) map.fitBounds(coords, { padding: [60, 60] }); }, [coords, map]);
  return null;
};

const Chip = ({ aqi }) => (
  <span style={{ background: aqi == null ? RISK.unknown.color : getBand(aqi).color, color: "#fff", borderRadius: 4, padding: "0 4px", fontWeight: 700 }}>{aqi == null ? "AQI n/a" : `AQI ${aqi}`}</span>
);

const kindLabel = (s) => (s?.kind === "observed" ? "station reading" : s?.kind === "modelled" ? "modelled" : "");
const shortName = (p) => p.name.split(",").slice(0, 2).join(",");

const RouteMap = ({ route, pts, from, to }) => {
  const [sat, setSat] = useState(true);
  const coords = route.coordinates;
  const high = pts.filter((p) => riskOf(p.aqi) === "high").length;
  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#e5eee9]" data-testid="route-map">
      <MapContainer center={coords[0]} zoom={11} minZoom={4} scrollWheelZoom style={{ height: 440, width: "100%" }}>
        {sat
          ? <TileLayer key="sat" attribution="Tiles © Esri, Maxar, Earthstar Geographics" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" />
          : <TileLayer key="osm" attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />}
        <Fit coords={coords} />
        {pts.map((p, i) => <Circle key={`z${i}`} center={[p.lat, p.lng]} radius={1100} pathOptions={{ color: RISK[riskOf(p.aqi)].color, weight: 1, fillColor: RISK[riskOf(p.aqi)].color, fillOpacity: 0.28 }} />)}
        <Polyline positions={coords} pathOptions={{ color: "#06b6d4", weight: 5, opacity: 0.95 }} />
        {pts.slice(1, -1).map((p, i) => (
          <CircleMarker key={`w${i}`} center={[p.lat, p.lng]} radius={8} pathOptions={{ color: "#fff", weight: 2, fillColor: RISK[riskOf(p.aqi)].color, fillOpacity: 1 }}>
            <Tooltip direction="top" opacity={1}><div className="text-xs"><b>Waypoint {i + 1}</b> · {Math.abs(p.km - pts[0].km).toFixed(1)} km<br /><Chip aqi={p.aqi} /> {RISK[riskOf(p.aqi)].label}{p.aqi != null ? ` · ${kindLabel(p.summary)}` : ""}</div></Tooltip>
          </CircleMarker>
        ))}
        <Marker position={[pts[0].lat, pts[0].lng]} icon={START}>
          <Tooltip permanent direction="top" offset={[0, -16]} opacity={1}><span data-testid="route-start-label" className="text-xs">Start: <b>{shortName(from)}</b> <Chip aqi={pts[0].aqi} /></span></Tooltip>
        </Marker>
        <Marker position={[pts[pts.length - 1].lat, pts[pts.length - 1].lng]} icon={END}>
          <Tooltip permanent direction="bottom" offset={[0, 16]} opacity={1}><span data-testid="route-dest-label" className="text-xs">Destination: <b>{shortName(to)}</b> <Chip aqi={pts[pts.length - 1].aqi} /></span></Tooltip>
        </Marker>
      </MapContainer>
      <button type="button" data-testid="route-layer-toggle" onClick={() => setSat((v) => !v)} className="absolute right-3 top-3 z-[500] rounded-full bg-slate-900/85 px-3 py-1.5 text-xs font-semibold text-sky-200 shadow-md backdrop-blur hover:bg-slate-900">{sat ? "Satellite view · switch to street" : "Street view · switch to satellite"}</button>
      <div data-testid="route-legend" className="absolute bottom-4 left-4 z-[500] hidden rounded-xl sm:block bg-white/90 p-3 text-[11px] text-slate-600 shadow-md backdrop-blur">
        {["high", "moderate", "safe"].map((k) => <div key={k} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: RISK[k].color }} />{RISK[k].label}</div>)}
        <div className="flex items-center gap-2"><span className="h-1 w-4 rounded" style={{ background: "#06b6d4" }} />Route path</div>
      </div>
      <div data-testid="route-summary-chip" className="absolute bottom-4 right-3 z-[500] rounded-lg bg-slate-900/85 px-3 py-1.5 text-xs font-medium text-white shadow-md backdrop-blur">{pts.length} waypoints • {high} high risk zone{high === 1 ? "" : "s"}</div>
    </div>
  );
};

const inIndia = (p) => p.lat >= 6 && p.lat <= 38 && p.lng >= 68 && p.lng <= 98;
const hourIn = (ts, tz) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: tz }).format(new Date(ts))) % 24;
const windowBest = (rows, a, b, tz) => rows.filter((r) => { const h = hourIn(r.ts, tz); return h >= a && h < b; }).reduce((best, r) => (!best || r.avg < best.avg ? r : best), null);
const fmt = (ts, tz) => new Date(ts).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: tz });

const BestTime = ({ rows, pts, route, tz }) => {
  if (!rows.length) return <div data-testid="best-time-unavailable" className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">Best travel time unavailable: not enough modelled air quality data along this route.</div>;
  const best = rows.reduce((b, r) => (r.avg < b.avg ? r : b));
  const worst = rows.reduce((b, r) => (r.avg > b.avg ? r : b));
  const now = rows[0];
  const am = windowBest(rows, 6, 10, tz);
  const pm = windowBest(rows, 16, 20, tz);
  const same = best.ts === now.ts;
  return (
    <div className="vh-card p-5" data-testid="route-best-time">
      <p className="vh-eyebrow">Best commute time · next 24 hours</p>
      <h3 className="mb-1 flex items-center gap-2 font-display text-lg font-bold text-emerald-950"><Clock className="h-5 w-5 text-emerald-600" />Cleanest hour to travel</h3>
      <p data-testid="best-time-headline" className="text-sm text-slate-700">
        {same ? "Travelling now is already the cleanest hour of the next 24 hours: " : <>Leave around <b>{fmt(best.ts, tz)}</b>: </>}route average AQI <b>{best.avg}</b> ({getBand(best.avg).label}){!same && <> vs <b>{now.avg}</b> ({getBand(now.avg).label}) if you go now</>}. The worst hour is <b>{fmt(worst.ts, tz)}</b> (AQI {worst.avg}).
      </p>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {am && <span data-testid="best-morning" className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-900">Best morning slot (6–10 AM local): {fmt(am.ts, tz)} · AQI {am.avg}</span>}
        {pm && <span data-testid="best-evening" className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-900">Best evening slot (4–8 PM local): {fmt(pm.ts, tz)} · AQI {pm.avg}</span>}
        {route.duration_min && <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">{route.distance_km} km · about {route.duration_min} min by road</span>}
      </div>
      <div className="mt-4 h-52" data-testid="best-time-chart">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 320, height: 200 }}>
          <BarChart data={rows.map((r) => ({ ...r, label: new Date(r.ts).toLocaleTimeString([], { hour: "numeric", timeZone: tz }) }))} margin={{ left: -10, right: 6, top: 6 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5eee9" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={2} />
            <YAxis tick={{ fontSize: 10 }} />
            <ChartTip formatter={(v) => [`AQI ${v}`, "Route average"]} labelFormatter={(_, p) => (p?.[0] ? fmt(p[0].payload.ts, tz) : "")} />
            <Bar dataKey="avg" radius={[3, 3, 0, 0]}>{rows.map((r) => <Cell key={r.ts} fill={r.ts === best.ts ? "#047857" : getBand(r.avg).color} fillOpacity={r.ts === best.ts ? 1 : 0.55} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-slate-500"><ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />Based on CPCB-method AQI from Open-Meteo CAMS model forecasts (about 44 km grid) averaged over {pts.length} points along the route, so it shows regional hour-to-hour change, not street-level pollution. It is informational, not medical advice. Walking or cycling increases exposure.</p>
    </div>
  );
};

export const RouteSection = ({ home, work }) => {
  const [reverse, setReverse] = useState(false);
  const [state, setState] = useState({ status: "loading", route: null, pts: [] });
  const key = `${home.lat},${home.lng}|${work.lat},${work.lng}`;

  useEffect(() => {
    let alive = true;
    setState({ status: "loading", route: null, pts: [] });
    api.get(`/route?from_lat=${home.lat}&from_lng=${home.lng}&to_lat=${work.lat}&to_lng=${work.lng}`)
      .then(async (route) => {
        const data = await Promise.all(route.waypoints.map((w) => fetchLocationData({ id: `wp-${w.lat.toFixed(2)}-${w.lng.toFixed(2)}`, lat: w.lat, lng: w.lng }).catch(() => null)));
        if (!alive) return;
        const pts = route.waypoints.map((w, i) => ({ ...w, data: data[i], summary: data[i]?.summary, aqi: data[i]?.summary?.aqi ?? null }));
        setState({ status: "ready", route, pts });
      })
      .catch((e) => alive && setState({ status: "error", route: null, pts: [], message: e.status === 422 ? `${String(e.message).replace(/\.$/, "")}.` : "The route could not be loaded right now." }));
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const pts = useMemo(() => (reverse ? [...state.pts].reverse() : state.pts), [state.pts, reverse]);
  const rows = useMemo(() => {
    if (!state.pts.length) return [];
    const start = Math.floor(Date.now() / 3600000) * 3600000;
    const byTs = new Map();
    state.pts.forEach((p) => (p.data?.hours || []).forEach((h) => {
      if (h.aqi == null || h.ts < start || h.ts >= start + 24 * 3600000) return;
      byTs.set(h.ts, [...(byTs.get(h.ts) || []), h.aqi]);
    }));
    const need = Math.ceil(state.pts.length * 0.8);
    return [...byTs.entries()].filter(([, v]) => v.length >= need).sort((a, b) => a[0] - b[0]).map(([ts, v]) => ({ ts: ts + (inIndia(home) ? 1800000 : 0), avg: Math.round(v.reduce((s, x) => s + x, 0) / v.length) }));
  }, [state.pts, home]);

  const [from, to] = reverse ? [work, home] : [home, work];
  return (
    <section className="mt-6 space-y-5" data-testid="route-section">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="vh-eyebrow">Route map &amp; health navigation</p>
          <h2 className="flex items-center gap-2 font-display text-xl font-bold text-emerald-950"><Navigation className="h-5 w-5 text-emerald-600" />{from.name.split(",")[0]} → {to.name.split(",")[0]}</h2>
        </div>
        <button type="button" data-testid="route-direction-toggle" onClick={() => setReverse((v) => !v)} className="flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-4 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"><ArrowLeftRight className="h-3.5 w-3.5" />Reverse direction</button>
      </div>
      {state.status === "loading" && <div className="grid h-40 place-items-center rounded-2xl border border-[#e5eee9] bg-white"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" /></div>}
      {state.status === "error" && <p data-testid="route-error" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{state.message} No values are invented.</p>}
      {state.status === "ready" && (
        <>
          {state.route.kind === "straight_line" && <p data-testid="route-straight-note" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">The road route service is unavailable, so a straight line between the two places is shown instead of the real road path.</p>}
          <RouteMap route={state.route} pts={pts} from={from} to={to} />
          <p className="text-[11px] text-slate-500" data-testid="route-source-note">Route: {state.route.provider}. Waypoint AQI uses the same data as the rest of VayuHealth: an observed station AQI where a fresh one is nearby, otherwise a CPCB-method modelled AQI (labelled in each tooltip). Risk zones: High above AQI 200, moderate 101–200, safe up to 100.</p>
          {new Set(state.pts.map((p) => p.aqi)).size === 1 && state.pts[0].aqi != null && <p data-testid="route-uniform-note" className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">All waypoints fall inside the same ~44 km model grid cell, so they share one AQI. This map cannot show street-level differences along the route.</p>}
          <BestTime rows={rows} pts={state.pts} route={state.route} tz={inIndia(home) ? "Asia/Kolkata" : undefined} />
        </>
      )}
    </section>
  );
};
