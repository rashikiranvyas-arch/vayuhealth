import { useMemo } from "react";
import { Circle, CircleMarker, MapContainer, TileLayer, Tooltip as LTooltip } from "react-leaflet";
import { getBand } from "@/data/aqi";
import { TrendChart } from "@/components/vayu/TrendChart";
import { fmtDay, KindBadge, Section } from "@/components/business/common";

/** Daily PM2.5/PM10: modelled past and model forecast drawn as separate series. */
export const DailyTrend = ({ daily, testId = "daily-trend-chart" }) => {
  const data = useMemo(() => daily.map((d) => {
    const fc = d.kind === "forecast" || d.kind === "mixed";
    return { label: fmtDay(d.date), pm25: !fc || d.kind === "mixed" ? d.pm25 : null, pm10: !fc || d.kind === "mixed" ? d.pm10 : null, pm25f: fc ? d.pm25 : null, pm10f: fc ? d.pm10 : null };
  }), [daily]);
  return (
    <TrendChart testId={testId} data={data} unit="µg/m³" height={260} interval="preserveStartEnd"
      series={[{ key: "pm25", name: "PM2.5 (modelled)", color: "#047857" }, { key: "pm10", name: "PM10 (modelled)", color: "#0ea5e9" },
        { key: "pm25f", name: "PM2.5 forecast", color: "#f59e0b" }, { key: "pm10f", name: "PM10 forecast", color: "#a855f7" }]}
      refLine={{ value: 60, label: "CPCB 24h PM2.5 standard 60", color: "#ea580c" }} />
  );
};

export const HourlyTrend = ({ hourly, testId = "hourly-trend-chart" }) => {
  const data = useMemo(() => hourly.filter((_, i) => i % 2 === 0).map((h) => {
    const d = new Date(h.ts);
    const fc = h.kind === "forecast";
    return { label: d.toLocaleString("en-IN", { weekday: "short", hour: "numeric" }), aqi: fc ? null : h.aqi, aqif: fc ? h.aqi : null };
  }), [hourly]);
  return (
    <TrendChart testId={testId} data={data} height={220} interval="preserveStartEnd"
      series={[{ key: "aqi", name: "AQI (modelled, CPCB method)", color: "#047857" }, { key: "aqif", name: "AQI forecast", color: "#f59e0b" }]}
      refLine={{ value: 200, label: "Poor >200", color: "#ea580c" }} />
  );
};

export const DiurnalChart = ({ diurnal, testId = "diurnal-chart" }) => (
  <TrendChart testId={testId} height={200} unit="µg/m³" interval={2}
    data={diurnal.map((d) => ({ label: `${String(d.hour).padStart(2, "0")}:00`, pm25: d.pm25, pm10: d.pm10 }))}
    series={[{ key: "pm25", name: "PM2.5 avg", color: "#047857" }, { key: "pm10", name: "PM10 avg", color: "#0ea5e9" }]} />
);

export const BandDistribution = ({ items, testId = "band-distribution" }) => {
  const counts = {};
  items.forEach((x) => { const b = getBand(x.aqi); counts[b.key] = (counts[b.key] || { n: 0, b }); counts[b.key].n += 1; });
  const total = items.length || 1;
  return (
    <div data-testid={testId}>
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
        {Object.values(counts).map(({ n, b }) => <div key={b.key} style={{ width: `${(n / total) * 100}%`, background: b.color }} title={`${b.label}: ${n}`} />)}
      </div>
      <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-600">
        {Object.values(counts).map(({ n, b }) => <span key={b.key} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: b.color }} />{b.label}: {n}</span>)}
      </div>
    </div>
  );
};

export const AreaMap = ({ center, radiusKm, stations = [], cells = [], label, testId = "area-map" }) => (
  <div data-testid={testId} className="overflow-hidden rounded-2xl">
    <MapContainer center={[center.lat, center.lng]} zoom={radiusKm > 15 ? 10 : 11} scrollWheelZoom={false} style={{ height: 300, width: "100%" }}>
      <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {radiusKm > 0 && <Circle center={[center.lat, center.lng]} radius={radiusKm * 1000} pathOptions={{ color: "#047857", weight: 1.5, fillOpacity: 0.04 }} />}
      {cells.map((c) => (
        <CircleMarker key={`${c.grid_lat}${c.grid_lng}`} center={[c.grid_lat, c.grid_lng]} radius={9} pathOptions={{ color: getBand(c.aqi).color, dashArray: "3 3", fillOpacity: 0.25 }}>
          <LTooltip>Model cell ({c.covers.join(", ")}): AQI {c.aqi} {c.category} · modelled</LTooltip>
        </CircleMarker>
      ))}
      {stations.map((s) => (
        <CircleMarker key={`${s.name}${s.lat}`} center={[s.lat, s.lng]} radius={7} pathOptions={{ color: "#fff", weight: 2, fillColor: getBand(s.aqi).color, fillOpacity: 1 }}>
          <LTooltip>{s.name}: AQI {s.aqi} {s.category} · observed{s.provisional ? " (provisional)" : ""}</LTooltip>
        </CircleMarker>
      ))}
      <CircleMarker center={[center.lat, center.lng]} radius={8} pathOptions={{ color: "#fff", weight: 3, fillColor: "#1d4ed8", fillOpacity: 1 }}>
        <LTooltip permanent direction="top">{label}</LTooltip>
      </CircleMarker>
    </MapContainer>
  </div>
);

export const SummaryCard = ({ summary, title = "Air quality now", testId = "current-aqi-card" }) => {
  const b = summary?.aqi != null ? getBand(summary.aqi) : null;
  return (
    <div data-testid={testId} className="vh-card h-full p-5" style={b ? { background: b.bg, borderColor: b.border } : undefined}>
      <p className="vh-eyebrow">{title}</p>
      {summary?.aqi == null ? <p className="mt-3 text-sm text-slate-500">{summary?.reason || "Data unavailable"}</p> : (
        <>
          <div className="mt-2 flex items-baseline gap-2">
            <span data-testid={`${testId}-value`} className="font-display text-4xl font-extrabold text-emerald-950">{summary.aqi}</span>
            <span className="font-semibold" style={{ color: b.text }}>{summary.category}</span>
          </div>
          <div className="mt-2"><KindBadge kind={summary.kind === "observed" ? "observed" : "modelled"} /></div>
          <p className="mt-2 text-xs text-slate-600">{summary.kind === "observed" ? `${summary.station} · ${summary.provider || ""}` : "CPCB method on Open-Meteo CAMS model averages (not official)"}</p>
          <p className="text-[11px] text-slate-500">Valid {new Date(summary.timestamp).toLocaleString("en-IN")}</p>
        </>
      )}
    </div>
  );
};

export const StatCard = ({ label, value, hint, testId }) => (
  <div data-testid={testId} className="vh-card h-full p-5">
    <p className="vh-eyebrow">{label}</p>
    <p className="mt-2 font-display text-3xl font-extrabold text-emerald-950">{value}</p>
    {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
  </div>
);

export const PatternSection = ({ trends }) => (
  <div className="grid gap-6 xl:grid-cols-2">
    <Section title="PM2.5 & PM10 – past 30 days and 5-day forecast" eyebrow="Daily averages" testId="daily-trend-section" right={<div className="flex gap-1.5"><KindBadge kind="modelled" /><KindBadge kind="forecast" /></div>}>
      {trends.daily.length ? <DailyTrend daily={trends.daily} /> : <p className="text-sm text-slate-500">Model data unavailable.</p>}
    </Section>
    <Section title="Hourly AQI – last 48 h and next 5 days" eyebrow="CPCB method, 24h/8h rolling" testId="hourly-trend-section" right={<div className="flex gap-1.5"><KindBadge kind="modelled" /><KindBadge kind="forecast" /></div>}>
      {trends.hourly.length ? <HourlyTrend hourly={trends.hourly} /> : <p className="text-sm text-slate-500">Model data unavailable.</p>}
    </Section>
    <Section title="Typical daily pattern (last 30 days)" eyebrow={`Average by local hour${trends.timezone ? ` · ${trends.timezone}` : ""}`} testId="diurnal-section" className="xl:col-span-2" right={<KindBadge kind="modelled" />}>
      <DiurnalChart diurnal={trends.diurnal} />
      <p className="mt-2 text-xs text-slate-500">Historical pattern from hourly model values; it shows when pollution usually peaks, not a prediction.</p>
    </Section>
  </div>
);
