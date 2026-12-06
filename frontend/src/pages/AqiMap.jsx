import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Circle, CircleMarker, MapContainer, Marker, Polygon, Rectangle, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { AlertTriangle, Crosshair, Layers, MapPin, Radio } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/vayu/CitySelect";
import { DemoNotice, AqiBadge } from "@/components/vayu/brand";
import { useVayu } from "@/context/AppContext";
import { AQI_BANDS, LIMITS, getBand } from "@/data/aqi";
import { CITIES } from "@/data/cities";
import { LOCALITIES, distanceKm, inLocality } from "@/data/localities";
import { fetchModelGrid, fetchStations } from "@/lib/live";

const GREY = "#9ca3af";
const MIN_ZOOM_STATIONS = 8;
const MIN_ZOOM_GRID = 7;
const CELL = 0.2;

const stationLook = (s) => {
  if (s.status === "not_loaded") return { color: GREY, label: "Details not loaded (zoom in)", dashed: false };
  if (s.status === "stale" || s.status === "no_data" || s.status === "invalid") return { color: GREY, label: "Data unavailable", dashed: false };
  if (s.aqi != null) return { color: getBand(s.aqi).color, label: s.official ? `AQI ${s.aqi} (CPCB official feed)` : `AQI ${s.aqi} (official method)`, dashed: false };
  if (s.aqi_provisional != null) return { color: getBand(s.aqi_provisional).color, label: `Provisional ${s.aqi_provisional}`, dashed: true };
  return { color: GREY, label: "No index computable", dashed: false };
};

const ViewportWatcher = ({ onChange }) => {
  const map = useMap();
  const timer = useRef(null);
  const emit = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const b = map.getBounds();
      onChange({ bbox: [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()], zoom: map.getZoom() });
    }, 600);
  }, [map, onChange]);
  useMapEvents({ moveend: emit, zoomend: emit });
  useEffect(() => { emit(); return () => clearTimeout(timer.current); }, [emit]);
  return null;
};

const FlyTo = ({ target }) => {
  const map = useMap();
  useEffect(() => {
    if (!target) return;
    if (target.bbox) map.flyToBounds([[target.bbox[0], target.bbox[1]], [target.bbox[2], target.bbox[3]]], { duration: 0.8, maxZoom: 13 });
    else map.flyTo([target.lat, target.lng], target.zoom || 9, { duration: 0.8 });
  }, [target, map]);
  return null;
};

const userIcon = L.divIcon({ html: `<div data-testid="user-location-marker" style="width:22px;height:22px;border-radius:999px;background:#2563eb;border:4px solid #fff;box-shadow:0 0 0 3px rgba(37,99,235,.35),0 2px 8px rgba(0,0,0,.4)"></div>`, className: "", iconSize: [22, 22], iconAnchor: [11, 11] });

const clusterIcon = (n) => L.divIcon({ html: `<div style="background:#104c3a;color:#fff;border:3px solid #fff;border-radius:999px;width:34px;height:34px;display:grid;place-items:center;font:700 12px 'DM Sans',sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.3)">${n}</div>`, className: "", iconSize: [34, 34] });

const StationLayer = ({ stations, zoom, selected, onSelect }) => {
  const map = useMap();
  const items = useMemo(() => {
    if (zoom >= 12) return stations.map((s) => ({ type: "s", s }));
    const size = (360 / (256 * 2 ** zoom)) * 44;
    const groups = new Map();
    stations.forEach((s) => {
      const k = `${Math.floor(s.lat / size)}:${Math.floor(s.lng / size)}`;
      groups.set(k, [...(groups.get(k) || []), s]);
    });
    return [...groups.values()].map((g) => (g.length === 1 ? { type: "s", s: g[0] } : { type: "c", g }));
  }, [stations, zoom]);
  return items.map((it) => {
    if (it.type === "c") {
      const lat = it.g.reduce((a, s) => a + s.lat, 0) / it.g.length;
      const lng = it.g.reduce((a, s) => a + s.lng, 0) / it.g.length;
      return <Marker key={`c${lat}${lng}`} position={[lat, lng]} icon={clusterIcon(it.g.length)} eventHandlers={{ click: () => map.fitBounds(it.g.map((s) => [s.lat, s.lng]), { maxZoom: 13, padding: [40, 40] }) }} />;
    }
    const s = it.s;
    const look = stationLook(s);
    const sel = selected?.uid === s.uid;
    return (
      <CircleMarker key={s.uid} center={[s.lat, s.lng]} radius={sel ? 12 : 9} eventHandlers={{ click: () => onSelect(s) }}
        pathOptions={{ color: s.status === "conflict" ? "#ea580c" : sel ? "#062319" : "#ffffff", weight: sel || s.status === "conflict" ? 3 : 2, dashArray: look.dashed ? "3 3" : undefined, fillColor: look.color, fillOpacity: look.dashed ? 0.6 : 0.95 }}>
        <Tooltip direction="top" offset={[0, -8]} opacity={1}>
          <div className="text-xs"><b>{s.name.split(",")[0]}</b><br />{look.label}<br />Observed · {s.age_minutes != null ? `${s.age_minutes} min ago` : "no timestamp"}</div>
        </Tooltip>
      </CircleMarker>
    );
  });
};

const Field = ({ k, v }) => (
  <div className="flex justify-between gap-3 text-xs"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium text-emerald-950">{v}</dd></div>
);

const StationDetail = ({ s }) => {
  const look = stationLook(s);
  return (
    <div data-testid="station-detail" className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div><p className="font-display text-base font-bold text-emerald-950">{s.name.split(",").slice(0, 2).join(",")}</p><p className="text-xs text-slate-500">{s.lat.toFixed(4)}, {s.lng.toFixed(4)}</p></div>
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-800">{s.official ? "Official feed" : "Observed"}</span>
      </div>
      <div className="rounded-xl border p-3" style={{ borderColor: look.color }}>
        <p className="text-sm font-semibold" style={{ color: look.color === GREY ? "#475569" : getBand(s.aqi ?? s.aqi_provisional ?? 0).text }} data-testid="station-aqi-label">{look.label}</p>
        {s.aqi != null && <p className="text-xs text-slate-500">{s.aqi_category} · dominant {LIMITS[s.dominant]?.name}</p>}
        {s.aqi == null && s.aqi_provisional != null && <p className="text-xs text-amber-800">Provisional latest-hour index, not a 24-hour CPCB AQI.</p>}
      </div>
      <dl className="space-y-1.5">
        <Field k="Provider" v={s.provider || "Unknown"} />
        <Field k="Delivered via" v={s.source_via} />
        <Field k="Observed at" v={s.observed_at ? new Date(s.observed_at).toLocaleString() : "—"} />
        <Field k="Age" v={s.age_minutes != null ? `${s.age_minutes} min` : "—"} />
        <Field k="AQI standard" v={s.standard} />
        {!s.official && <Field k="Hourly data collected" v={`${s.hours_collected}/24 h`} />}
      </dl>
      {(s.latest || s.averages) && (
        <div className="grid grid-cols-3 gap-1.5 text-center">
          {Object.entries(s.latest || s.averages).filter(([k, v]) => v != null && LIMITS[k]).map(([k, v]) => (
            <div key={k} className="rounded-lg bg-emerald-50 p-1.5"><p className="text-[10px] uppercase text-slate-500">{LIMITS[k].name}</p><p className="text-sm font-bold text-emerald-950">{v}</p></div>
          ))}
        </div>
      )}
      {s.official && <p className="text-[10px] leading-snug text-slate-500">Pollutant values are the averages published by CPCB through data.gov.in (µg/m³; CO mg/m³). The AQI is computed by VayuHealth with the CPCB method.</p>}
      {s.latest && <p className="text-[10px] leading-snug text-slate-500">Latest-hour concentrations are derived from the provider's sub-indices relayed by WAQI (µg/m³; CO mg/m³).</p>}
      {s.warnings.map((w) => (
        <p key={w} data-testid="station-warning" className="flex items-start gap-1.5 rounded-lg bg-amber-50 p-2 text-xs text-amber-900"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</p>
      ))}
    </div>
  );
};

export default function AqiMap() {
  const { city, setCityId, cityNow, location } = useVayu();
  const localities = LOCALITIES[city.isGps ? city.nearId : city.id] || [];
  const here = city.isGps && !city.previous && location.place ? location.place : null;
  const [recentre, setRecentre] = useState(0);
  const [localityId, setLocalityId] = useState("city");
  const [showStations, setShowStations] = useState(true);
  const [showHeat, setShowHeat] = useState(true);
  const [view, setView] = useState(null);
  const [stationRes, setStationRes] = useState({ status: "idle", stations: [], counts: {} });
  const [grid, setGrid] = useState({ status: "idle", cells: [] });
  const [selected, setSelected] = useState(null);

  const locality = localities.find((l) => l.id === localityId);
  const target = useMemo(() => (locality ? { bbox: locality.bbox } : { lat: city.lat, lng: city.lng, zoom: city.isGps ? 12 : 10, seq: recentre }), [locality, city, recentre]);
  useEffect(() => { setLocalityId("city"); setSelected(null); }, [city.id]);

  const onView = useCallback((v) => setView(v), []);
  const bboxStr = view?.bbox.map((x) => x.toFixed(2)).join(",");

  useEffect(() => {
    if (!view || !showStations) return;
    if (view.zoom < MIN_ZOOM_STATIONS) { setStationRes({ status: "zoom", stations: [], counts: {} }); return; }
    let alive = true;
    setStationRes((p) => ({ ...p, status: "loading" }));
    fetchStations(view.bbox).then((r) => alive && setStationRes(r)).catch(() => alive && setStationRes({ status: "error", stations: [], counts: {} }));
    return () => { alive = false; };
  }, [bboxStr, showStations]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!view || !showHeat) return;
    const [s, w, n, e] = view.bbox;
    if (view.zoom < MIN_ZOOM_GRID || ((n - s) / 0.4 + 2) * ((e - w) / 0.4 + 2) > 100) { setGrid({ status: "zoom", cells: [] }); return; }
    let alive = true;
    setGrid((p) => ({ ...p, status: "loading" }));
    fetchModelGrid(view.bbox).then((r) => alive && setGrid(r)).catch(() => alive && setGrid({ status: "error", cells: [] }));
    return () => { alive = false; };
  }, [bboxStr, showHeat]); // eslint-disable-line react-hooks/exhaustive-deps

  const centre = locality || city;
  const stations = useMemo(() => (stationRes.stations || []).map((s) => ({ ...s, dist: distanceKm(centre.lat, centre.lng, s.lat, s.lng) })), [stationRes, centre]);
  const valid = stations.filter((s) => s.status === "ok" || s.status === "conflict");
  const nearest = [...valid].sort((a, b) => a.dist - b.dist).slice(0, 3);
  const inside = locality ? stations.filter((s) => inLocality(locality, s.lat, s.lng)) : [];
  const insideValid = inside.filter((s) => s.status === "ok" || s.status === "conflict");
  const cell = useMemo(() => (grid.cells || []).reduce((best, c) => (!best || distanceKm(centre.lat, centre.lng, c.lat, c.lng) < distanceKm(centre.lat, centre.lng, best.lat, best.lng) ? c : best), null), [grid, centre]);
  const unavailable = (stationRes.counts?.stale || 0) + (stationRes.counts?.no_data || 0) + (stationRes.counts?.invalid || 0) + (stationRes.counts?.not_loaded || 0);
  const cities = CITIES.map((c) => ({ c, cur: cityNow(c) })).sort((a, b) => (b.cur.aqi ?? -1) - (a.cur.aqi ?? -1));

  return (
    <div>
      <PageHeader eyebrow="Interactive map" title="AQI map" subtitle="Observed station readings and modelled pollution, shown as separate layers.">
        <Select value={localityId} onValueChange={setLocalityId} disabled={!localities.length}>
          <SelectTrigger data-testid="locality-select" aria-label="Select locality" className="h-11 w-full rounded-xl border-emerald-200 bg-white sm:w-[210px]"><MapPin className="mr-1 h-4 w-4 text-emerald-600" /><SelectValue placeholder="Locality" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="city">{localities.length ? `Whole ${city.name}` : "No localities defined"}</SelectItem>
            {localities.map((l) => <SelectItem key={l.id} value={l.id} data-testid={`locality-${l.id}`}>{l.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </PageHeader>
      <DemoNotice className="mb-4" />

      <div className="mb-4 flex flex-wrap items-center gap-5 rounded-2xl border border-[#e5eee9] bg-white px-4 py-3" data-testid="layer-toggles">
        <label className="flex items-center gap-2 text-sm font-medium text-emerald-950"><Switch data-testid="layer-stations" checked={showStations} onCheckedChange={setShowStations} /><Radio className="h-4 w-4 text-emerald-700" />Station markers <span className="text-xs font-normal text-slate-500">(observed)</span></label>
        <label className="flex items-center gap-2 text-sm font-medium text-emerald-950"><Switch data-testid="layer-heatmap" checked={showHeat} onCheckedChange={setShowHeat} /><Layers className="h-4 w-4 text-orange-600" />Model heatmap <span className="text-xs font-normal text-slate-500">(modelled, ~44 km cells)</span></label>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-3 lg:col-span-8">
          <div className="vh-card relative z-0 overflow-hidden p-2" data-testid="aqi-map-card">
            <MapContainer center={[city.lat, city.lng]} zoom={10} minZoom={4} scrollWheelZoom style={{ height: 520, width: "100%" }}>
              <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <ViewportWatcher onChange={onView} />
              <FlyTo target={target} />
              {showHeat && (grid.cells || []).map((c) => (
                <Rectangle key={`${c.lat}${c.lng}`} bounds={[[c.lat - CELL, c.lng - CELL], [c.lat + CELL, c.lng + CELL]]} pathOptions={{ stroke: true, weight: 0.5, color: "#ffffff", fillColor: getBand(c.aqi).color, fillOpacity: 0.38 }}>
                  <Tooltip sticky><div className="text-xs"><b>Modelled · {c.category}</b><br />AQI {c.aqi} (CPCB method, model 24h avg)<br />PM2.5 {c.pm25} · PM10 {c.pm10}<br />Open-Meteo CAMS, 0.4° grid<br />Valid {new Date(c.valid_time).toLocaleString()}</div></Tooltip>
                </Rectangle>
              ))}
              {locality && (locality.boundary
                ? <Polygon positions={locality.boundary.positions} pathOptions={{ color: "#104c3a", weight: 2, dashArray: "6 5", fillColor: "#104c3a", fillOpacity: 0.05 }} />
                : <Rectangle bounds={[[locality.bbox[0], locality.bbox[1]], [locality.bbox[2], locality.bbox[3]]]} pathOptions={{ color: "#104c3a", weight: 2, dashArray: "6 5", fillOpacity: 0 }} />)}
              {here && <Circle center={[here.lat, here.lng]} radius={Math.min(Math.max(here.accuracy || 0, 50), 5000)} pathOptions={{ color: "#2563eb", weight: 1, fillColor: "#2563eb", fillOpacity: 0.1 }} />}
              {here && <Marker position={[here.lat, here.lng]} icon={userIcon} zIndexOffset={1000}><Tooltip direction="top" offset={[0, -10]} opacity={1}>You are here{here.accuracy ? ` (±${here.accuracy} m)` : ""}</Tooltip></Marker>}
              {showStations && <StationLayer stations={stations} zoom={view?.zoom ?? 10} selected={selected} onSelect={setSelected} />}
            </MapContainer>
            {city.isGps && <button type="button" data-testid="map-recentre-button" onClick={() => { setLocalityId("city"); setRecentre((n) => n + 1); }} className="absolute right-5 top-5 z-[500] flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-emerald-900 shadow-md hover:bg-emerald-50"><Crosshair className="h-3.5 w-3.5" />Centre on me</button>}
            <div className="absolute bottom-5 left-5 z-[500] hidden rounded-xl border border-emerald-100 bg-white/90 p-3 text-[11px] text-slate-600 shadow-md backdrop-blur sm:block" data-testid="map-legend">
              {AQI_BANDS.map((b) => <div key={b.key} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: b.color }} />{b.label}</div>)}
              <div className="mt-1 flex items-center gap-2 border-t pt-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: GREY }} />Data unavailable</div>
              <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-slate-600" />Provisional (latest hour)</div>
              <div className="mt-1 text-[10px]">Circles = observed · Squares = modelled</div>
            </div>
          </div>
          <div className="space-y-1 text-xs text-slate-600" data-testid="map-status">
            {showStations && stationRes.status === "zoom" && <p>Zoom in to load station markers (needs a neighbourhood-level view).</p>}
            {showStations && stationRes.status === "not_configured" && <p>Station feed is not configured.</p>}
            {showStations && stationRes.status === "error" && <p className="text-amber-800">Station data unavailable right now. No values are invented.</p>}
            {showStations && stationRes.status === "ok" && <p data-testid="station-counts">{stations.length} stations in view: {valid.length} with fresh data{unavailable ? `, ${unavailable} unavailable (stale, no data or invalid)` : ""}{stationRes.counts?.conflict ? `, ${stationRes.counts.conflict} with conflicting readings` : ""}. Fresh means updated within 3 hours.</p>}
            {showStations && stationRes.official === "not_configured" && <p data-testid="official-feed-status">Official CPCB feed (data.gov.in) is not connected; station data comes from the WAQI relay.</p>}
            {showStations && stationRes.official === "error" && <p data-testid="official-feed-status" className="text-amber-800">Official CPCB feed (data.gov.in) is unavailable right now; showing WAQI-relayed station data only.</p>}
            {showStations && stationRes.official === "ok" && <p data-testid="official-feed-status">Official CPCB feed (data.gov.in) connected: official stations are listed first and replace WAQI duplicates within 500 m.</p>}
            {showHeat && grid.status === "zoom" && <p>Zoom in to load the model heatmap (limited to small areas at its real 0.4° resolution).</p>}
            {showHeat && grid.status === "error" && <p className="text-amber-800">Model data unavailable right now.</p>}
            {showHeat && grid.status === "ok" && <p>Heatmap: {grid.cells.length} Open-Meteo CAMS model cells (0.4° ≈ 44 km). It shows regional model estimates, not neighbourhood measurements.</p>}
          </div>
        </div>

        <div className="min-w-0 space-y-5 lg:col-span-4">
          <div className="vh-card p-5" data-testid="locality-panel">
            <p className="vh-eyebrow">{locality ? locality.name : city.name}</p>
            <h3 className="mb-3 font-display text-lg font-bold text-emerald-950">Nearest stations</h3>
            {locality && <p className="mb-2 text-xs text-slate-600" data-testid="locality-inside">{insideValid.length ? `${insideValid.length} station(s) with fresh data inside the locality boundary.` : "No station with fresh data inside the locality boundary."}</p>}
            {locality && <p className="mb-2 text-[11px] leading-snug text-slate-500" data-testid="locality-boundary-source">{locality.boundary ? `Boundary: OpenStreetMap shape (${locality.boundary.osm}) for "${locality.boundary.match.split(",").slice(0, 2).join(",").trim()}". Community-mapped; it may be a wider administrative area than the neighbourhood name and is not an official ward boundary.` : "Boundary: approximate box (no matching OpenStreetMap boundary found)."}</p>}
            {nearest.length === 0 && <p className="text-sm text-slate-500" data-testid="nearest-empty">{stationRes.status === "ok" ? "Data unavailable: no station with fresh data in this view." : "Zoom in to find nearby stations."}</p>}
            <div className="space-y-1.5">
              {nearest.map((s) => {
                const look = stationLook(s);
                return (
                  <button key={s.uid} data-testid={`nearest-station-${s.uid}`} onClick={() => setSelected(s)} className="flex w-full items-center gap-2 rounded-xl border border-[#e5eee9] px-3 py-2 text-left text-sm hover:bg-emerald-50">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: look.color }} />
                    <span className="min-w-0 flex-1 truncate font-medium text-emerald-950">{s.name.split(",")[0]}</span>
                    <span className="text-xs text-slate-500">{s.dist.toFixed(1)} km · {s.age_minutes} min</span>
                  </button>
                );
              })}
            </div>
            {nearest[0] && nearest[0].dist > 5 && <p className="mt-2 text-xs text-amber-800">Nearest valid station is {nearest[0].dist.toFixed(1)} km away; it may not represent this locality.</p>}
            {showHeat && cell && (
              <div className="mt-4 rounded-xl border border-orange-200 bg-orange-50/60 p-3 text-xs text-slate-700" data-testid="model-cell-info">
                <p className="font-semibold text-orange-900">Modelled at this location</p>
                <p>AQI {cell.aqi} ({cell.category}) · dominant {LIMITS[cell.dominant]?.name}. Model cell centred {cell.grid_lat?.toFixed(2)}, {cell.grid_lng?.toFixed(2)} (≈44 km): coarse regional estimate, valid {new Date(cell.valid_time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p>
                {nearest[0]?.aqi_provisional != null && Math.abs(nearest[0].aqi_provisional - cell.aqi) > 100 && <p className="mt-1 font-medium text-amber-900">Model and nearest station differ by more than 100 AQI points. The station is an observation; the model is smoothed over a large area.</p>}
              </div>
            )}
          </div>

          <div className="vh-card p-5" data-testid="station-detail-card">
            <p className="vh-eyebrow">Station details</p>
            {selected ? <StationDetail s={stations.find((s) => s.uid === selected.uid) || selected} /> : <p className="mt-2 text-sm text-slate-500" data-testid="station-detail-empty">Click a station marker to see its provider, timestamp, pollutants and data-quality warnings.</p>}
          </div>

          <div className="vh-card p-5" data-testid="map-station-list">
            <p className="vh-eyebrow">City comparison</p>
            <h3 className="mb-3 font-display text-lg font-bold text-emerald-950">Same values as dashboard</h3>
            <div className="vh-scroll max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {cities.map(({ c, cur }) => (
                <button key={c.id} onClick={() => setCityId(c.id)} data-testid={`map-list-${c.id}`} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-emerald-50 ${c.id === city.id ? "bg-emerald-50 ring-1 ring-emerald-300" : ""}`}>
                  <span className="h-3 w-3 rounded-full" style={{ background: cur.aqi == null ? GREY : getBand(cur.aqi).color }} />
                  <span className="flex-1 font-medium text-emerald-950">{c.name}</span>
                  {cur.aqi == null ? <span className="text-xs text-slate-500">Data unavailable</span> : <><span className="font-display font-bold text-emerald-950">{cur.aqi}</span><AqiBadge aqi={cur.aqi} className="hidden xl:inline-flex" /></>}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-slate-500">Station AQI where an official 24h value exists; otherwise modelled (CPCB method).</p>
          </div>
        </div>
      </div>
    </div>
  );
}
