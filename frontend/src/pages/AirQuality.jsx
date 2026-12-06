import { useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/vayu/CitySelect";
import { DemoNotice, AqiBadge } from "@/components/vayu/brand";
import { PollutantCard } from "@/components/vayu/PollutantCard";
import { TrendChart } from "@/components/vayu/TrendChart";
import { useVayu } from "@/context/AppContext";
import { AQI_BANDS, LIMITS, getBand } from "@/data/aqi";
import { CITIES, getCity } from "@/data/cities";
import { Link } from "react-router-dom";

const SERIES = {
  aqi: { name: "AQI", color: "#104c3a", unit: "" },
  pm25: { name: "PM2.5", color: "#10b981", unit: "µg/m³" },
  pm10: { name: "PM10", color: "#1f8365", unit: "µg/m³" },
  no2: { name: "NO₂", color: "#f59e0b", unit: "µg/m³" },
  o3: { name: "O₃", color: "#ea580c", unit: "µg/m³" },
};

export default function AirQuality() {
  const { city, current, history24, setCityId, cityNow, getDaily } = useVayu();
  const [metric, setMetric] = useState("pm25");
  const [range, setRange] = useState("24h");
  const daily = getDaily(range === "7d" ? 7 : 30);
  const data = range === "24h" ? history24 : daily.data;
  const s = SERIES[metric];
  const ranking = CITIES.map((c) => ({ c, aqi: cityNow(c).aqi })).sort((a, b) => (b.aqi ?? -1) - (a.aqi ?? -1));

  return (
    <div>
      <PageHeader eyebrow="Air quality" title={`Air quality in ${city.name}`} subtitle="Pollutant levels measured against India's NAAQS limits and WHO guidelines." />
      <DemoNotice scope="cities" className="mb-6" />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {Object.keys(LIMITS).map((k) => <PollutantCard key={k} id={k} value={current[k]} big />)}
      </div>

      <div className="vh-card mt-6 p-6" data-testid="air-trend-card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg font-bold text-emerald-950">Pollutant history</h3>
          <div className="flex flex-wrap gap-2">
            <Tabs value={metric} onValueChange={setMetric}>
              <TabsList className="bg-emerald-50">
                {Object.entries(SERIES).map(([k, v]) => (
                  <TabsTrigger key={k} value={k} data-testid={`metric-${k}`} className="data-[state=active]:bg-emerald-800 data-[state=active]:text-white">{v.name}</TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Tabs value={range} onValueChange={setRange}>
              <TabsList className="bg-emerald-50">
                {["24h", "7d", "30d"].map((r) => (
                  <TabsTrigger key={r} value={r} data-testid={`range-${r}`} className="data-[state=active]:bg-emerald-800 data-[state=active]:text-white">{r}</TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
        </div>
        {range !== "24h" && (daily.live
          ? <p data-testid="history-live-note" className="mb-2 text-xs text-slate-500">Daily averages from Open-Meteo CAMS model data (past full days).</p>
          : <p data-testid="history-demo-note" className="mb-2 text-xs text-amber-800">Past-days history could not be loaded; showing demonstration data.</p>)}
        <TrendChart testId="air-trend-chart" height={300} data={data} unit={s.unit} series={[{ key: metric, name: s.name, color: s.color }]} />
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-5">
        <div className="vh-card p-6 lg:col-span-2" data-testid="aqi-scale-card">
          <p className="vh-eyebrow">India NAQI scale</p>
          <h3 className="mb-4 font-display text-lg font-bold text-emerald-950">What the numbers mean</h3>
          <ul className="space-y-2">
            {AQI_BANDS.map((b) => (
              <li key={b.key} className={`flex items-center justify-between rounded-xl border px-3 py-2 text-sm ${getBand(current.aqi).key === b.key ? "ring-2 ring-emerald-500" : ""}`} style={{ background: b.bg, borderColor: b.border }}>
                <span className="flex items-center gap-2 font-semibold" style={{ color: b.text }}><span className="h-3 w-3 rounded-full" style={{ background: b.color }} />{b.label}</span>
                <span className="font-mono text-xs text-slate-600">{b.min}–{b.max}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="vh-card p-6 lg:col-span-3" data-testid="city-ranking-card">
          <p className="vh-eyebrow">Compare locations</p>
          <h3 className="mb-4 font-display text-lg font-bold text-emerald-950">Most to least polluted</h3>
          <div className="max-h-[360px] space-y-1.5 overflow-y-auto pr-1 vh-scroll">
            {ranking.map(({ c, aqi }, i) => (
              <button key={c.id} onClick={() => setCityId(c.id)} data-testid={`rank-row-${c.id}`} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-emerald-50 ${c.id === city.id ? "bg-emerald-50 ring-1 ring-emerald-300" : ""}`}>
                <span className="w-5 font-mono text-xs text-slate-400">{i + 1}</span>
                <span className="flex-1 font-medium text-emerald-950">{c.name}<span className="ml-2 text-xs text-slate-500">{c.region}</span></span>
                {aqi == null ? <span className="text-xs text-slate-500">Data unavailable</span> : <><span className="font-display font-bold text-emerald-950">{aqi}</span><AqiBadge aqi={aqi} className="hidden sm:inline-flex" /></>}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">Select a row to switch location. See them on the <Link className="font-semibold text-emerald-700 underline" to="/dashboard/map">AQI map</Link>.</p>
        </div>
      </div>
    </div>
  );
}
