import { Link } from "react-router-dom";
import { CloudRain, Droplets, Eye, Thermometer, Wind, ArrowRight, Sun, Gauge } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState } from "react";
import { PageHeader } from "@/components/vayu/CitySelect";
import { DemoNotice, AqiBadge } from "@/components/vayu/brand";
import { AqiGauge } from "@/components/vayu/AqiGauge";
import { PollutantCard, WeatherStat } from "@/components/vayu/PollutantCard";
import { TrendChart } from "@/components/vayu/TrendChart";
import { PrecautionsPanel } from "@/components/vayu/PrecautionsPanel";
import { useVayu, firstName } from "@/context/AppContext";
import { getBand, summarizeDays, toTemp, weatherLabel } from "@/data/aqi";

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

const RiskCard = ({ risk, aqi }) => {
  const b = getBand(aqi);
  return (
    <div data-testid="risk-indicator" className="vh-card flex h-full flex-col p-6">
      <p className="vh-eyebrow">Environmental health risk</p>
      <div className="mt-3 flex items-end justify-between">
        <p data-testid="risk-level" className="font-display text-4xl font-extrabold tracking-tight" style={{ color: risk.color }}>{risk.label}</p>
        <p className="text-sm text-slate-500">Score <b className="text-emerald-950">{risk.score}</b>/100</p>
      </div>
      <div className="mt-4 h-3 overflow-hidden rounded-full" style={{ background: "linear-gradient(90deg,#10b981,#84cc16,#f59e0b,#ea580c,#dc2626)" }}>
        <div className="relative h-full">
          <span className="absolute top-1/2 h-5 w-1.5 -translate-y-1/2 rounded-full border border-white bg-emerald-950 shadow transition-all duration-700" style={{ left: `calc(${risk.score}% - 3px)` }} />
        </div>
      </div>
      <p className="mt-4 text-sm text-slate-600">
        {b.risk}. {risk.sensitive ? "Your profile marks you as more sensitive to air pollution, so your score is raised." : "Based on today's AQI and your activity level."}
      </p>
      <Link to="/dashboard/health-insights" data-testid="risk-details-link" className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-emerald-700 hover:text-emerald-900">
        See health insights <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
};

export default function Overview() {
  const { city, current, history24, forecast, profile, risk, user, getDaily, dataStatus } = useVayu();
  const [range, setRange] = useState("24h");
  const unit = profile.settings.temp_unit;
  const band = getBand(current.aqi);
  const daily = getDaily(range === "7d" ? 7 : 30);
  const trend = range === "24h" ? history24 : daily.data;
  const days = summarizeDays(forecast);
  const peak = forecast.reduce((a, b) => (b.aqi > a.aqi ? b : a));

  return (
    <div>
      <PageHeader eyebrow={`${city.name}, ${city.region}`} title={`${greeting()}, ${firstName(user, profile)}`} subtitle="Here is your environmental health snapshot for today." />
      <DemoNotice className="mb-6" />
      {dataStatus?.mode === "live" && current.aqi >= 301 && (
        <div data-testid="overview-care-callout" className="vh-rise mb-6 flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-red-900"><b>{getBand(current.aqi).label} air near you (AQI {current.aqi}).</b> Limit outdoor exposure. High AQI alone does not mean you need hospital care; if you have breathing difficulty or chest pain, see nearby clinics and hospitals.</p>
          <Link to="/dashboard/care" data-testid="overview-care-link" className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800">Nearby care <ArrowRight className="h-4 w-4" /></Link>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div data-testid="aqi-card" className="vh-card vh-rise relative overflow-hidden p-6 lg:col-span-5">
          <div className="absolute -right-16 -top-16 h-52 w-52 rounded-full opacity-20 blur-3xl" style={{ background: band.color }} />
          <div className="flex items-center justify-between">
            <p className="vh-eyebrow">Current AQI</p>
            <AqiBadge aqi={current.aqi} testId="aqi-category" />
          </div>
          <AqiGauge aqi={current.aqi} />
          <p className="mt-1 text-center text-sm text-slate-600">{band.risk} · {band.label} air in {city.name}</p>
        </div>

        <div className="grid grid-cols-2 gap-5 lg:col-span-4">
          <PollutantCard id="pm25" value={current.pm25} />
          <PollutantCard id="pm10" value={current.pm10} />
          <div className="vh-card col-span-2 p-5" data-testid="weather-card">
            <div className="flex items-center justify-between">
              <p className="vh-eyebrow">Weather</p>
              <span className="text-xs text-slate-500">{weatherLabel(current)}</span>
            </div>
            <div className="mt-2 flex items-center gap-4">
              <p className="font-display text-5xl font-extrabold text-emerald-950">{toTemp(current.temp, unit)}°<span className="text-xl text-slate-500">{unit}</span></p>
              <div className="grid flex-1 grid-cols-2 gap-2 text-xs text-slate-600">
                <span className="flex items-center gap-1.5"><Droplets className="h-3.5 w-3.5 text-emerald-600" />{current.humidity}% humidity</span>
                <span className="flex items-center gap-1.5"><Wind className="h-3.5 w-3.5 text-emerald-600" />{current.wind} km/h</span>
                <span className="flex items-center gap-1.5"><CloudRain className="h-3.5 w-3.5 text-emerald-600" />{current.rain}% rain</span>
                <span className="flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5 text-emerald-600" />{current.pressure} hPa</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-3"><RiskCard risk={risk} aqi={current.aqi} /></div>

        <div className="vh-card p-6 lg:col-span-8" data-testid="pollution-trend-card">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="vh-eyebrow">Pollution trend</p>
              <h3 className="font-display text-lg font-bold text-emerald-950">PM2.5 & PM10 in {city.name}</h3>
            </div>
            <Tabs value={range} onValueChange={setRange}>
              <TabsList className="bg-emerald-50">
                {["24h", "7d", "30d"].map((r) => (
                  <TabsTrigger key={r} value={r} data-testid={`trend-range-${r}`} className="data-[state=active]:bg-emerald-800 data-[state=active]:text-white">{r}</TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          {range !== "24h" && (daily.live
            ? <p data-testid="history-live-note" className="mb-2 text-xs text-slate-500">Daily averages from Open-Meteo CAMS model data (past full days).</p>
            : <p data-testid="history-demo-note" className="mb-2 text-xs text-amber-800">Past-days history could not be loaded; showing demonstration data.</p>)}
          <TrendChart testId="pollution-trend-chart" data={trend} unit="µg/m³" series={[{ key: "pm25", name: "PM2.5", color: "#10b981" }, { key: "pm10", name: "PM10", color: "#104c3a" }]} refLine={{ value: 60, label: "NAAQS PM2.5 (24h) 60" }} />
        </div>

        <div className="vh-card p-6 lg:col-span-4" data-testid="forecast-preview-card">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="vh-eyebrow">72-hour forecast</p>
              <h3 className="font-display text-lg font-bold text-emerald-950">Next 3 days</h3>
            </div>
            <Link to="/dashboard/forecast" data-testid="forecast-preview-link" className="text-sm font-semibold text-emerald-700 hover:text-emerald-900">Full forecast</Link>
          </div>
          <div className="space-y-3">
            {days.slice(0, 3).map((d) => {
              const b = getBand(d.aqi);
              return (
                <div key={d.key} data-testid={`forecast-preview-${d.label.toLowerCase()}`} className="flex items-center gap-3 rounded-xl border border-[#e5eee9] p-3">
                  <div className="w-12 text-center">
                    <p className="text-sm font-bold text-emerald-950">{d.label}</p>
                    <p className="text-[11px] text-slate-500">{d.dateLabel}</p>
                  </div>
                  <div className="h-8 w-px bg-[#e5eee9]" />
                  <div className="flex-1">
                    <p className="text-sm font-semibold" style={{ color: b.text }}>AQI {d.aqi} · {b.label}</p>
                    <p className="text-[11px] text-slate-500">{toTemp(d.temp, unit)}° · {d.rain}% rain chance</p>
                  </div>
                  <span className="h-10 w-1.5 rounded-full" style={{ background: b.color }} />
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-slate-500">Peak expected around <b className="text-emerald-950">{peak.dayLabel} {peak.label}</b> (AQI {peak.aqi}).</p>
        </div>

        <div className="vh-card p-6 lg:col-span-12" data-testid="precautions-card">
          <div className="mb-4">
            <p className="vh-eyebrow">Personalised precautions</p>
            <h3 className="font-display text-lg font-bold text-emerald-950">What to do today in {city.name}</h3>
          </div>
          <PrecautionsPanel aqi={current.aqi} profile={profile} />
          <p className="mt-4 text-xs text-slate-500">General guidance only; not medical advice. Update your <Link to="/dashboard/profile" className="font-semibold text-emerald-700 underline">health profile</Link> to personalise further.</p>
        </div>
      </div>
    </div>
  );
}
