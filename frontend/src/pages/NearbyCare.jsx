import { useMemo, useState } from "react";
import { BadgeCheck, Hospital, Info, Navigation, Phone, Siren, Stethoscope } from "lucide-react";
import { CircleMarker, MapContainer, TileLayer, Tooltip as LTooltip } from "react-leaflet";
import { PageHeader } from "@/components/vayu/CitySelect";
import { useVayu } from "@/context/AppContext";
import { getBand } from "@/data/aqi";
import { api } from "@/lib/api";
import { ErrorBox, Spinner, useLoad } from "@/components/business/common";

const FILTERS = [["all", "All"], ["respiratory", "Respiratory / chest"], ["hospital", "Hospitals"], ["clinic", "Clinics & doctors"]];
const track = (id, action) => { api.post("/care/track", { facility_id: id, action }).catch(() => {}); };

export const DangerCareNote = ({ aqi }) => {
  const b = getBand(aqi);
  return (
    <div data-testid="care-guidance" className="rounded-2xl border p-4 text-sm" style={{ background: b.bg, borderColor: b.border, color: b.text }}>
      <p className="flex items-center gap-2 font-semibold"><Info className="h-4 w-4" />Air quality is {b.label} here (AQI {aqi})</p>
      <p className="mt-1 text-slate-700">High AQI on its own does not mean you need hospital care. Reduce time outdoors and follow the precautions in Health Insights. Seek medical care if you have breathlessness, chest pain or tightness, wheezing that does not settle, or if a lung or heart condition gets worse. Emergency: call <b>112</b> (ambulance <b>108</b>).</p>
    </div>
  );
};

const FacilityRow = ({ f, i }) => (
  <li data-testid="care-item" data-verified={f.verified} className={`rounded-2xl border p-4 ${f.verified ? "border-emerald-300 bg-emerald-50/50" : "border-[#e5eee9] bg-white"}`}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="font-semibold text-emerald-950">{i + 1}. {f.name}</p>
        <p className="text-xs text-slate-500">{f.type_label}{f.emergency ? " · 24×7 emergency" : ""} · <b>{f.distance_km} km</b> away (straight line)</p>
      </div>
      {f.verified
        ? <span data-testid="care-verified-badge" className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-semibold text-white"><BadgeCheck className="h-3.5 w-3.5" />VayuHealth verified</span>
        : <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">Public listing · not verified</span>}
    </div>
    {f.specialties?.length > 0 && <p className="mt-2 flex flex-wrap gap-1">{f.specialties.slice(0, 5).map((s) => <span key={s} className="rounded-full bg-white px-2 py-0.5 text-[11px] text-emerald-900 ring-1 ring-emerald-100">{s}</span>)}</p>}
    {f.address && <p className="mt-2 text-xs text-slate-600">{f.address}</p>}
    {f.hours && <p className="text-xs text-slate-500">Hours: {f.hours}</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      <a href={f.directions_url} target="_blank" rel="noreferrer" onClick={() => track(f.id, "directions")} data-testid="care-directions" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"><Navigation className="h-3.5 w-3.5" />Directions</a>
      {f.phone && <a href={`tel:${f.phone.split(";")[0].replace(/[^+\d]/g, "")}`} onClick={() => track(f.id, "call")} data-testid="care-call" className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"><Phone className="h-3.5 w-3.5" />{f.phone.split(";")[0]}</a>}
    </div>
    <p className="mt-2 text-[10px] uppercase tracking-wider text-slate-400">{f.source}</p>
  </li>
);

export default function NearbyCare() {
  const { city, current, dataStatus } = useVayu();
  const [radius, setRadius] = useState(10);
  const [filter, setFilter] = useState("all");
  const ready = city && !city.locating;
  const { data, loading, error, reload } = useLoad(ready ? `/care/nearby?lat=${city.lat}&lng=${city.lng}&radius_km=${radius}` : null);
  const items = useMemo(() => (data?.items || []).filter((f) => filter === "all" || (filter === "respiratory" ? f.respiratory : filter === "hospital" ? f.type === "hospital" : f.type !== "hospital")), [data, filter]);
  return (
    <div data-testid="nearby-care-page">
      <PageHeader eyebrow="Nearby care" title="Healthcare near you" subtitle={`Hospitals, respiratory clinics and dispensaries around ${city?.name || "your location"}. Verified listings first, then respiratory-relevant and closest options.`} />
      {dataStatus.mode === "live" && current?.aqi != null && <div className="mb-6"><DangerCareNote aqi={current.aqi} /></div>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, l]) => <button key={k} data-testid={`care-filter-${k}`} onClick={() => setFilter(k)} className={`rounded-full border px-3 py-1 text-sm ${filter === k ? "border-emerald-700 bg-emerald-800 text-white" : "border-[#e5eee9] bg-white text-slate-600"}`}>{l}</button>)}
        <span className="ml-auto text-sm text-slate-500">Radius</span>
        {[5, 10, 25].map((r) => <button key={r} data-testid={`care-radius-${r}`} onClick={() => setRadius(r)} className={`rounded-lg border px-2.5 py-1 text-sm ${radius === r ? "border-emerald-700 text-emerald-900" : "border-[#e5eee9] text-slate-500"}`}>{r} km</button>)}
      </div>
      {!ready || loading ? <Spinner text="Finding nearby healthcare… (first search in an area can take up to 20 seconds)" testId="care-loading" /> : error ? <ErrorBox error={error} onRetry={reload} /> : (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <p className="mb-3 text-xs text-slate-500" data-testid="care-counts">{data.counts.verified} verified · {data.counts.public} public listings within {data.radius_km} km (public: {data.public_scope}){data.osm_status === "stale" ? " · public listings from cache (directory temporarily unavailable)" : data.osm_status === "error" ? " · public directory unavailable right now" : ""}</p>
            {items.length === 0 ? <p className="vh-card p-6 text-sm text-slate-500" data-testid="care-empty">No facilities match this filter in the selected radius.</p> : (
              <ul className="space-y-3" data-testid="care-list">{items.slice(0, 30).map((f, i) => <FacilityRow key={f.id} f={f} i={i} />)}</ul>
            )}
          </div>
          <div className="space-y-4 lg:col-span-2">
            <div className="overflow-hidden rounded-2xl lg:sticky lg:top-4">
              <MapContainer center={[city.lat, city.lng]} zoom={radius > 10 ? 11 : 12} scrollWheelZoom={false} style={{ height: 380, width: "100%" }}>
                <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
                {items.slice(0, 30).map((f, i) => (
                  <CircleMarker key={f.id} center={[f.lat, f.lng]} radius={f.verified ? 9 : 6} pathOptions={{ color: "#fff", weight: 2, fillColor: f.verified ? "#047857" : f.type === "hospital" ? "#dc2626" : "#0ea5e9", fillOpacity: 1 }}>
                    <LTooltip>{i + 1}. {f.name} · {f.distance_km} km{f.verified ? " · verified" : ""}</LTooltip>
                  </CircleMarker>
                ))}
                <CircleMarker center={[city.lat, city.lng]} radius={8} pathOptions={{ color: "#fff", weight: 3, fillColor: "#1d4ed8", fillOpacity: 1 }}><LTooltip permanent direction="top">You</LTooltip></CircleMarker>
              </MapContainer>
            </div>
            <div className="vh-card space-y-2 p-4 text-xs text-slate-600">
              <p className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-emerald-700" />VayuHealth verified <span className="h-3 w-3 rounded-full bg-red-600" />Hospital <span className="h-3 w-3 rounded-full bg-sky-500" />Clinic / doctor</p>
              {data.sources.map((s) => <p key={s.name}><b className="text-emerald-950">{s.name}:</b> {s.note}{s.url && <> <a className="underline" href={s.url} target="_blank" rel="noreferrer">licence</a></>}</p>)}
              <p className="flex gap-2"><Siren className="h-4 w-4 shrink-0 text-red-600" />Call ahead before visiting; listings may not show current availability. In an emergency call 112.</p>
              <p className="flex gap-2"><Stethoscope className="h-4 w-4 shrink-0 text-emerald-700" />VayuHealth does not share your location or identity with any facility.</p>
            </div>
          </div>
        </div>
      )}
      <p className="mt-6 flex items-center gap-2 text-xs text-slate-400"><Hospital className="h-3.5 w-3.5" />Distances are straight-line; use Directions for travel time.</p>
    </div>
  );
}
