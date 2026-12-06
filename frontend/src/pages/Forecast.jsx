import { useState } from "react";
import { CloudRain, Clock, Sparkles } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/vayu/CitySelect";
import { DemoNotice } from "@/components/vayu/brand";
import { TrendChart } from "@/components/vayu/TrendChart";
import { useVayu } from "@/context/AppContext";
import { bestWindow, getBand, summarizeDays, toTemp, weatherLabel } from "@/data/aqi";

const METRICS = {
  aqi: { label: "AQI", color: "#104c3a", unit: "" },
  pm25: { label: "PM2.5", color: "#10b981", unit: "µg/m³" },
  temp: { label: "Temperature", color: "#f59e0b", unit: "°C" },
  wind: { label: "Wind", color: "#1f8365", unit: "km/h" },
  rain: { label: "Rain chance", color: "#2563eb", unit: "%" },
};

export default function Forecast() {
  const { city, forecast, profile } = useVayu();
  const [metric, setMetric] = useState("aqi");
  const m = METRICS[metric];
  const days = summarizeDays(forecast);
  const win = bestWindow(forecast, 3, 24);
  const unit = profile.settings.temp_unit;
  const chartData = forecast.map((p) => ({ ...p, temp: unit === "F" ? toTemp(p.temp, "F") : p.temp }));

  return (
    <div>
      <PageHeader eyebrow="72-hour outlook" title={`Forecast for ${city.name}`} subtitle="Hourly air quality and weather projection for the next three days." />
      <DemoNotice className="mb-6" />

      <div className="vh-card mb-6 flex flex-col gap-3 bg-gradient-to-r from-emerald-900 to-emerald-700 p-6 text-white sm:flex-row sm:items-center" data-testid="best-window-card">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/15"><Sparkles className="h-6 w-6 text-emerald-200" /></span>
        <div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-emerald-200">Best time outdoors · next 24h</p>
          <p className="font-display text-xl font-bold">{win.start.dayLabel} {win.start.label} – {win.end.label}</p>
          <p className="text-sm text-emerald-100">Cleanest 3-hour window, average AQI {win.avg} ({getBand(win.avg).label}).</p>
        </div>
      </div>

      <div className="vh-card p-6" data-testid="forecast-chart-card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg font-bold text-emerald-950">Hourly projection</h3>
          <Tabs value={metric} onValueChange={setMetric}>
            <TabsList className="h-auto flex-wrap bg-emerald-50">
              {Object.entries(METRICS).map(([k, v]) => (
                <TabsTrigger key={k} value={k} data-testid={`forecast-metric-${k}`} className="data-[state=active]:bg-emerald-800 data-[state=active]:text-white">{v.label}</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
        <TrendChart testId="forecast-chart" height={300} data={chartData} interval={5} unit={metric === "temp" ? `°${unit}` : m.unit} series={[{ key: metric, name: m.label, color: m.color }]} refLine={metric === "aqi" ? { value: 100, label: "Satisfactory limit 100", color: "#84cc16" } : undefined} />
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-3">
        {days.slice(0, 3).map((d, idx) => {
          const b = getBand(d.aqi);
          return (
            <div key={d.key} data-testid={`forecast-day-${idx}`} className="vh-card p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-display text-lg font-bold text-emerald-950">{d.label}</p>
                  <p className="text-xs text-slate-500">{d.dateLabel}</p>
                </div>
                <span className="rounded-full px-3 py-1 text-xs font-semibold" style={{ background: b.bg, color: b.text, border: `1px solid ${b.border}` }}>{b.label}</span>
              </div>
              <p className="mt-4 font-display text-4xl font-extrabold" style={{ color: b.color }}>{d.aqi}<span className="ml-1 text-sm font-medium text-slate-500">avg AQI</span></p>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-slate-500">Cleanest hour</dt><dd className="font-semibold text-emerald-950">{d.best.label} · {d.best.aqi}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Worst hour</dt><dd className="font-semibold text-emerald-950">{d.worst.label} · {d.worst.aqi}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Temperature</dt><dd className="font-semibold text-emerald-950">{toTemp(d.temp, unit)}°{unit}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Rain chance</dt><dd className="flex items-center gap-1 font-semibold text-emerald-950"><CloudRain className="h-3.5 w-3.5 text-sky-600" />{d.rain}%</dd></div>
              </dl>
            </div>
          );
        })}
      </div>

      <div className="vh-card mt-6 p-6" data-testid="hourly-strip-card">
        <h3 className="mb-4 flex items-center gap-2 font-display text-lg font-bold text-emerald-950"><Clock className="h-5 w-5 text-emerald-600" />Hour by hour</h3>
        <div className="vh-scroll flex gap-2 overflow-x-auto pb-3">
          {forecast.map((p) => {
            const b = getBand(p.aqi);
            return (
              <div key={p.ts} data-testid={`hour-chip-${p.i}`} className="w-[68px] shrink-0 rounded-xl border p-2 text-center" style={{ background: b.bg, borderColor: b.border }}>
                <p className="text-[10px] font-semibold text-slate-500">{p.hour === 0 || p.i === 0 ? p.dayLabel : ""}</p>
                <p className="text-xs font-semibold text-emerald-950">{p.label}</p>
                <p className="my-1 font-display text-lg font-extrabold" style={{ color: b.text }}>{p.aqi}</p>
                <p className="text-[10px] text-slate-500">{toTemp(p.temp, unit)}° · {p.rain}%</p>
              </div>
            );
          })}
        </div>
        <p className="mt-1 text-xs text-slate-500">{weatherLabel(forecast[0])} expected in the coming hours. Hourly values are model forecasts and can change.</p>
      </div>
    </div>
  );
}
