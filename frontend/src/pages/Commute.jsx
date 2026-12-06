import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Briefcase, Home, Loader2, LocateFixed, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { fetchLocationData } from "@/lib/live";
import { PageHeader } from "@/components/vayu/CitySelect";
import { AqiBadge } from "@/components/vayu/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getBand } from "@/data/aqi";
import { RouteSection } from "@/components/vayu/RouteSection";

const KINDS = { home: { label: "Home", icon: Home, color: "#047857" }, work: { label: "Work", icon: Briefcase, color: "#c2410c" } };

const nowIndex = (hours) => hours.reduce((b, h, i) => (h.ts <= Date.now() ? i : b), 0);
const time = (t) => (t ? new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

const PlaceSetter = ({ kind, onSave, onCancel }) => {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (q.trim().length < 3) { setResults([]); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      setBusy(true); setMsg("");
      api.get(`/geo/search?q=${encodeURIComponent(q.trim())}`)
        .then((r) => { if (alive) { setResults(r.results); if (!r.results.length) setMsg("No matching place found."); } })
        .catch((e) => alive && setMsg(e.message))
        .finally(() => alive && setBusy(false));
    }, 600);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);

  const useHere = () => {
    if (!navigator.geolocation) { setMsg("Location is not supported by this browser."); return; }
    setBusy(true); setMsg("");
    navigator.geolocation.getCurrentPosition(
      (p) => { setBusy(false); onSave({ lat: p.coords.latitude, lng: p.coords.longitude }); },
      (e) => { setBusy(false); setMsg(e.code === 1 ? "Location permission was denied. Search for a place instead." : "Could not get your location. Search for a place instead."); },
      { timeout: 15000, maximumAge: 60000 },
    );
  };

  return (
    <div className="space-y-3" data-testid={`${kind}-setter`}>
      <div className="relative">
        <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
        <Input data-testid={`${kind}-search-input`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a locality, address or landmark" className="h-10 rounded-xl pl-9" />
      </div>
      <Button type="button" variant="outline" data-testid={`${kind}-use-current`} onClick={useHere} disabled={busy} className="w-full rounded-xl border-emerald-200 text-emerald-900"><LocateFixed className="mr-2 h-4 w-4" />Use my current location</Button>
      {busy && <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Working…</p>}
      {msg && <p data-testid={`${kind}-setter-message`} className="text-xs text-amber-800">{msg}</p>}
      <ul className="space-y-1">
        {results.map((r, i) => (
          <li key={`${r.lat}${r.lng}${i}`}>
            <button type="button" data-testid={`${kind}-result-${i}`} onClick={() => onSave({ lat: r.lat, lng: r.lng, name: r.label })} className="w-full rounded-lg px-3 py-2 text-left text-sm text-emerald-950 hover:bg-emerald-50">{r.label}<span className="block truncate text-[11px] text-slate-500">{r.display_name}</span></button>
          </li>
        ))}
      </ul>
      {onCancel && <button type="button" onClick={onCancel} className="text-xs text-slate-500 underline">Cancel</button>}
    </div>
  );
};

const PlaceCard = ({ kind, place, data, state, onSave, onRemove }) => {
  const [editing, setEditing] = useState(false);
  const { label, icon: Icon, color } = KINDS[kind];
  const s = data?.summary;
  const cur = data?.hours?.length ? data.hours[nowIndex(data.hours)] : null;
  const st = data?.station;
  const save = async (p) => { if (await onSave(kind, p)) setEditing(false); };
  return (
    <div className="vh-card p-5" data-testid={`${kind}-card`}>
      <div className="mb-4 flex items-center justify-between">
        <p className="flex items-center gap-2 font-display text-lg font-bold text-emerald-950"><span className="grid h-8 w-8 place-items-center rounded-lg text-white" style={{ background: color }}><Icon className="h-4 w-4" /></span>{label}</p>
        {place && !editing && (
          <div className="flex gap-3 text-xs">
            <button type="button" data-testid={`${kind}-change`} onClick={() => setEditing(true)} className="font-semibold text-emerald-800 hover:underline">Change</button>
            <button type="button" data-testid={`${kind}-remove`} onClick={() => onRemove(kind)} className="flex items-center gap-1 text-slate-500 hover:text-red-700"><Trash2 className="h-3.5 w-3.5" />Remove</button>
          </div>
        )}
      </div>
      {(!place || editing) ? <PlaceSetter kind={kind} onSave={save} onCancel={place ? () => setEditing(false) : null} /> : (
        <div className="space-y-4">
          <p data-testid={`${kind}-place-name`} className="text-sm font-medium text-slate-700">{place.name}</p>
          {state === "loading" && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Loading air quality…</p>}
          {state === "error" && <p className="text-sm text-amber-800">Air quality could not be loaded right now. No values are invented.</p>}
          {state === "ready" && (s?.aqi != null ? (
            <>
              <div className="flex items-end gap-3">
                <span data-testid={`${kind}-aqi`} className="font-display text-5xl font-bold" style={{ color: getBand(s.aqi).text }}>{s.aqi}</span>
                <AqiBadge aqi={s.aqi} className="mb-2" testId={`${kind}-band`} />
              </div>
              <span data-testid={`${kind}-source`} className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${s.kind === "observed" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>{s.kind === "observed" ? "Observed at station" : "Modelled (not official)"}</span>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-600">
                <dt>Source</dt><dd className="text-right font-medium text-emerald-950">{s.station || s.provider}</dd>
                <dt>As of</dt><dd className="text-right font-medium text-emerald-950">{time(s.timestamp)}</dd>
                {cur?.pm25 != null && <><dt>PM2.5 (model)</dt><dd className="text-right font-medium text-emerald-950">{Math.round(cur.pm25)} µg/m³</dd></>}
                {cur?.pm10 != null && <><dt>PM10 (model)</dt><dd className="text-right font-medium text-emerald-950">{Math.round(cur.pm10)} µg/m³</dd></>}
                {st && <><dt>Nearest station</dt><dd className="text-right font-medium text-emerald-950">{st.distance_km} km · {st.age_minutes} min ago</dd></>}
              </dl>
              <p className="text-[11px] leading-snug text-slate-500">{s.standard}</p>
            </>
          ) : <p data-testid={`${kind}-unavailable`} className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Data unavailable for this location.</p>)}
        </div>
      )}
    </div>
  );
};

const verdict = (home, work) => {
  const h = home?.summary, w = work?.summary;
  if (!h || !w) return null;
  if (h.aqi == null || w.aqi == null) return { text: "A comparison is not possible because air quality data is unavailable for one of the places.", tone: "slate" };
  const diff = w.aqi - h.aqi;
  const mix = h.kind !== w.kind ? " One value is observed and the other modelled, so treat the difference as approximate." : "";
  if (Math.abs(diff) < 10) return { text: `Home and Work have similar air today (AQI ${h.aqi} vs ${w.aqi}).${mix}`, tone: "emerald" };
  const [better, worse] = diff > 0 ? ["Home", "Work"] : ["Work", "Home"];
  return { text: `${worse} air is ${Math.abs(diff)} AQI points worse than ${better} (${worse === "Work" ? w.aqi : h.aqi} vs ${worse === "Work" ? h.aqi : w.aqi}).${mix}`, tone: Math.abs(diff) >= 50 ? "amber" : "emerald" };
};

export default function Commute() {
  const [places, setPlaces] = useState(null);
  const [data, setData] = useState({ home: null, work: null });
  const [state, setState] = useState({ home: "idle", work: "idle" });
  const [loadError, setLoadError] = useState(false);

  useEffect(() => { api.get("/places").then(setPlaces).catch(() => setLoadError(true)); }, []);

  const latest = useRef({});
  const loadKind = useCallback((kind, p) => {
    const stamp = `${p.lat},${p.lng}`;
    latest.current[kind] = stamp;
    setData((x) => ({ ...x, [kind]: null }));
    setState((s) => ({ ...s, [kind]: "loading" }));
    fetchLocationData({ id: `place-${kind}`, lat: p.lat, lng: p.lng })
      .then((d) => { if (latest.current[kind] !== stamp) return; setData((x) => ({ ...x, [kind]: d })); setState((s) => ({ ...s, [kind]: "ready" })); })
      .catch(() => latest.current[kind] === stamp && setState((s) => ({ ...s, [kind]: "error" })));
  }, []);

  const key = places ? ["home", "work"].map((k) => (places[k] ? `${places[k].lat},${places[k].lng}` : "")).join("|") : "";
  useEffect(() => {
    if (!places) return;
    ["home", "work"].forEach((k) => {
      if (places[k]) loadKind(k, places[k]);
      else { setData((x) => ({ ...x, [k]: null })); setState((s) => ({ ...s, [k]: "idle" })); }
    });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (kind, p) => {
    try {
      const doc = await api.put(`/places/${kind}`, p);
      setPlaces((x) => ({ ...x, [kind]: doc }));
      toast.success(`${KINDS[kind].label} saved`);
      return true;
    } catch (e) { toast.error(e.message || "Could not save this place"); return false; }
  };
  const remove = async (kind) => {
    try { await api.del(`/places/${kind}`); setPlaces((x) => ({ ...x, [kind]: null })); toast.success(`${KINDS[kind].label} removed`); } catch (e) { toast.error(e.message || "Could not remove"); }
  };

  const chart = useMemo(() => {
    const rows = new Map();
    ["home", "work"].forEach((k) => {
      const hrs = data[k]?.hours;
      if (!hrs) return;
      const i = nowIndex(hrs);
      hrs.slice(Math.max(0, i - 12), i + 25).forEach((h) => {
        if (h.aqi == null) return;
        const r = rows.get(h.ts) || { ts: h.ts, label: new Date(h.ts).toLocaleString([], { weekday: "short", hour: "numeric" }) };
        r[k] = h.aqi; rows.set(h.ts, r);
      });
    });
    return [...rows.values()].sort((a, b) => a.ts - b.ts);
  }, [data]);

  const v = verdict(data.home, data.work);
  const both = places?.home && places?.work;
  return (
    <div>
      <PageHeader showCity={false} eyebrow="Commute compare" title="Home vs Work air" subtitle="Save the two places you spend most time in and compare their air quality side by side." />
      {loadError && <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Saved places could not be loaded. Please refresh.</p>}
      {places && (
        <>
          <p className="mb-4 rounded-xl border border-emerald-100 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900" data-testid="commute-privacy-note">Places you save here are stored in your account only to show this comparison. You can change or remove them any time, and deleting your account removes them.</p>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {["home", "work"].map((k) => <PlaceCard key={k} kind={k} place={places[k]} data={data[k]} state={state[k]} onSave={save} onRemove={remove} />)}
          </div>
          {both && v && (
            <div data-testid="commute-verdict" className={`mt-5 rounded-2xl border p-4 text-sm font-medium ${v.tone === "amber" ? "border-amber-200 bg-amber-50 text-amber-900" : v.tone === "slate" ? "border-slate-200 bg-slate-50 text-slate-700" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>{v.text}</div>
          )}
          {both && <RouteSection home={places.home} work={places.work} />}
          {both && chart.length > 1 && (
            <div className="vh-card mt-5 p-5" data-testid="commute-chart">
              <p className="vh-eyebrow">12 h back · 24 h ahead</p>
              <h3 className="mb-3 font-display text-lg font-bold text-emerald-950">AQI over time (CPCB method, modelled)</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 320, height: 200 }}>
                  <LineChart data={chart} margin={{ left: -10, right: 8, top: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5eee9" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={5} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="home" name="Home" stroke={KINDS.home.color} strokeWidth={2.5} dot={false} connectNulls />
                    <Line type="monotone" dataKey="work" name="Work" stroke={KINDS.work.color} strokeWidth={2.5} dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">The chart uses Open-Meteo CAMS model data for both places (a ~44 km grid), so nearby places can look alike. Observed station readings are shown in the cards above when available.</p>
            </div>
          )}
        </>
      )}
      {!places && !loadError && <div className="grid h-40 place-items-center"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" /></div>}
    </div>
  );
}
