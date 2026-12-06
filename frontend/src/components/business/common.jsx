import { useCallback, useEffect, useState } from "react";
import { Database, Loader2, LocateFixed, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { getBand } from "@/data/aqi";

export const fmtINR = (paise) => `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
export const fmtDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
export const fmtTime = (ms) => new Date(ms).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" });

export const useLoad = (path, deps = []) => {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const load = useCallback(() => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    api.get(path).then((data) => setState({ loading: false, data, error: null })).catch((e) => setState({ loading: false, data: null, error: e }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
};

const KIND_STYLE = {
  observed: "border-sky-200 bg-sky-50 text-sky-800",
  modelled: "border-violet-200 bg-violet-50 text-violet-800",
  forecast: "border-amber-200 bg-amber-50 text-amber-800",
  estimate: "border-slate-300 bg-slate-50 text-slate-700",
};
const KIND_TEXT = { observed: "Observed · station", modelled: "Modelled · CAMS", forecast: "Forecast · model", estimate: "Estimate · not a count" };

export const KindBadge = ({ kind, className = "" }) => (
  <span data-testid={`kind-badge-${kind}`} className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${KIND_STYLE[kind] || KIND_STYLE.estimate} ${className}`}>
    {KIND_TEXT[kind] || kind}
  </span>
);

export const AqiPill = ({ aqi, category, testId }) => {
  if (aqi == null) return <span className="text-xs text-slate-400">n/a</span>;
  const b = getBand(aqi);
  return (
    <span data-testid={testId} className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold" style={{ background: b.bg, borderColor: b.border, color: b.text }}>
      {aqi} <span className="font-medium">{category || b.label}</span>
    </span>
  );
};

export const Section = ({ title, eyebrow, right, children, testId, className = "" }) => (
  <section data-testid={testId} className={`vh-card p-5 sm:p-6 ${className}`}>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        {eyebrow && <p className="vh-eyebrow mb-1">{eyebrow}</p>}
        <h2 className="font-display text-lg font-bold text-emerald-950">{title}</h2>
      </div>
      {right}
    </div>
    {children}
  </section>
);

export const SourcesList = ({ sources = [], testId = "data-sources" }) => (
  <div data-testid={testId} className="rounded-2xl border border-[#e5eee9] bg-white p-4 text-xs text-slate-600">
    <p className="mb-2 flex items-center gap-2 font-semibold text-emerald-950"><Database className="h-4 w-4 text-emerald-700" />Data sources & timestamps</p>
    <ul className="space-y-1.5">
      {sources.map((s, i) => (
        <li key={i}>
          <b className="text-emerald-950">{s.name}</b>{s.kind ? ` · ${s.kind}` : ""}{s.status ? ` · status: ${s.status.replace("_", " ")}` : ""}{s.count != null ? ` · ${s.count} station(s)` : ""}
          {s.fetched_at && <> · fetched {new Date(s.fetched_at).toLocaleString("en-IN")}</>}
          {s.coverage && <span className="block text-slate-500">Coverage: {s.coverage.split(" – ").map((x) => new Date(x).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric" })).join(" – ")}</span>}
          {s.note && <span className="block text-slate-500">{s.note}</span>}
        </li>
      ))}
    </ul>
  </div>
);

export const Spinner = ({ text = "Loading…", testId = "loading" }) => (
  <div data-testid={testId} className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin text-emerald-700" />{text}</div>
);

export const ErrorBox = ({ error, onRetry }) => (
  <div data-testid="error-box" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
    {error?.message || "Something went wrong"}
    {onRetry && <button onClick={onRetry} className="ml-3 font-semibold underline">Try again</button>}
  </div>
);

export const LocationPicker = ({ value, onChange, testId = "location-picker" }) => {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [manual, setManual] = useState({ lat: "", lng: "" });
  const applyManual = () => {
    const num = (v) => (/^\s*-?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN);
    const lat = num(manual.lat); const lng = num(manual.lng);
    if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) || Number.isNaN(lat) || Number.isNaN(lng)) { setMsg("Enter a valid latitude (−90 to 90) and longitude (−180 to 180)."); return; }
    setMsg(""); onChange({ lat, lng, label: "Entered coordinates" });
  };
  useEffect(() => {
    if (q.trim().length < 3) { setResults([]); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      setBusy(true); setMsg("");
      api.get(`/geo/search?q=${encodeURIComponent(q.trim())}`)
        .then((r) => { if (alive) { setResults(r.results); if (!r.results.length) setMsg("No matching place found."); } })
        .catch((e) => alive && setMsg(e.status >= 500 || !e.status ? "Address search is temporarily unavailable. Use your current location or enter coordinates below." : e.message))
        .finally(() => alive && setBusy(false));
    }, 600);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);
  const useHere = () => {
    if (!navigator.geolocation) { setMsg("Location is not supported by this browser."); return; }
    setBusy(true); setMsg("");
    navigator.geolocation.getCurrentPosition(
      (p) => { setBusy(false); onChange({ lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5), label: "Current location" }); },
      (e) => { setBusy(false); setMsg(e.code === 1 ? "Location permission was denied. Search for the address instead." : "Could not get your location."); },
      { timeout: 15000, maximumAge: 60000 },
    );
  };
  return (
    <div className="space-y-2" data-testid={testId}>
      <div className="relative">
        <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
        <Input data-testid={`${testId}-search`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search locality, address or landmark" className="h-10 rounded-xl pl-9" />
      </div>
      <Button type="button" variant="outline" size="sm" data-testid={`${testId}-current`} onClick={useHere} disabled={busy} className="rounded-xl border-emerald-200 text-emerald-900"><LocateFixed className="mr-2 h-4 w-4" />Use my current location</Button>
      {busy && <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Searching…</p>}
      {msg && <p className="text-xs text-amber-800">{msg}</p>}
      {results.length > 0 && (
        <ul className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-[#e5eee9] p-1">
          {results.map((r, i) => (
            <li key={`${r.lat}${r.lng}${i}`}>
              <button type="button" data-testid={`${testId}-result-${i}`} onClick={() => { onChange({ lat: r.lat, lng: r.lng, label: r.label }); setResults([]); setQ(""); }} className="w-full rounded-lg px-3 py-1.5 text-left text-sm text-emerald-950 hover:bg-emerald-50">
                {r.label}<span className="block truncate text-[11px] text-slate-500">{r.display_name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <details className="text-xs text-slate-600" data-testid={`${testId}-manual`}>
        <summary className="cursor-pointer font-medium text-emerald-900">Enter coordinates instead</summary>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input data-testid={`${testId}-lat`} value={manual.lat} onChange={(e) => setManual((p) => ({ ...p, lat: e.target.value }))} placeholder="Latitude e.g. 28.6139" className="h-9 w-40 rounded-lg" />
          <Input data-testid={`${testId}-lng`} value={manual.lng} onChange={(e) => setManual((p) => ({ ...p, lng: e.target.value }))} placeholder="Longitude e.g. 77.2090" className="h-9 w-40 rounded-lg" />
          <Button type="button" size="sm" variant="outline" className="rounded-lg" data-testid={`${testId}-apply`} onClick={applyManual}>Use</Button>
        </div>
        <p className="mt-1 text-slate-500">Tip: right-click the place in Google Maps or OpenStreetMap to copy its coordinates.</p>
      </details>
      {value?.lat != null && <p data-testid={`${testId}-value`} className="text-xs text-emerald-800">Selected: {value.label ? `${value.label} · ` : ""}{Number(value.lat).toFixed(4)}, {Number(value.lng).toFixed(4)}</p>}
    </div>
  );
};

export const downloadFile = async (path, fallbackName) => {
  const res = await fetch(`${process.env.REACT_APP_BACKEND_URL}/api${path}`, { credentials: "same-origin" });
  if (!res.ok) {
    let msg = "Download failed";
    try { msg = (await res.json()).detail || msg; } catch { /* ignore */ }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const name = (res.headers.get("content-disposition") || "").match(/filename="([^"]+)"/)?.[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
