import { useEffect, useState } from "react";
import { BellRing, Mail, MessageCircle, Smartphone, Bell, AlertTriangle, Info } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/vayu/CitySelect";
import { DemoNotice } from "@/components/vayu/brand";
import { useVayu } from "@/context/AppContext";
import { getBand } from "@/data/aqi";

const CHANNELS = [
  { id: "email", label: "Email", icon: Mail },
  { id: "push", label: "Push notification", icon: Bell },
  { id: "sms", label: "SMS", icon: Smartphone },
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
];

export default function Alerts() {
  const { city, forecast, current, profile, saveProfile } = useVayu();
  const [a, setA] = useState(profile.alerts);
  useEffect(() => setA(profile.alerts), [profile.alerts]);

  const triggers = forecast.filter((p) => p.aqi >= a.aqi_threshold || p.pm25 >= a.pm25_threshold);
  const feed = [];
  if (current.aqi >= a.aqi_threshold || current.pm25 >= a.pm25_threshold) {
    feed.push({ id: "now", level: "high", title: `Threshold exceeded now in ${city.name}`, body: `AQI ${current.aqi} (${getBand(current.aqi).label}), PM2.5 ${current.pm25} µg/m³.`, when: "Now" });
  }
  if (triggers.length) {
    const first = triggers[0];
    feed.push({ id: "fc", level: "warn", title: `${triggers.length} forecast hour${triggers.length > 1 ? "s" : ""} above your limits`, body: `First expected ${first.dayLabel} ${first.label} (AQI ${first.aqi}). Plan indoor activities around these hours.`, when: "Forecast" });
  }
  feed.push({ id: "tip", level: "info", title: "Daily digest", body: a.daily_digest ? "A morning summary of AQI, forecast peaks and precautions is scheduled (simulated)." : "Daily digest is switched off.", when: "Today" });

  const setCh = (id, v) => setA({ ...a, channels: { ...a.channels, [id]: v } });
  const dirty = JSON.stringify(a) !== JSON.stringify(profile.alerts);

  return (
    <div>
      <PageHeader eyebrow="Alerts & triggers" title="Pollution alerts" subtitle="Choose the levels that matter to you and how you want to be notified." />
      <DemoNotice className="mb-6" />

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-3">
          <div className="vh-card p-6" data-testid="thresholds-card">
            <h3 className="mb-5 font-display text-lg font-bold text-emerald-950">Trigger thresholds</h3>
            <div className="space-y-7">
              <div>
                <div className="mb-3 flex items-center justify-between text-sm"><span className="font-medium text-slate-700">Alert when AQI exceeds</span><b data-testid="aqi-threshold-value" className="font-display text-emerald-950">{a.aqi_threshold} · {getBand(a.aqi_threshold).label}</b></div>
                <Slider data-testid="aqi-threshold-slider" min={50} max={400} step={10} value={[a.aqi_threshold]} onValueChange={([v]) => setA({ ...a, aqi_threshold: v })} />
              </div>
              <div>
                <div className="mb-3 flex items-center justify-between text-sm"><span className="font-medium text-slate-700">Alert when PM2.5 exceeds</span><b data-testid="pm25-threshold-value" className="font-display text-emerald-950">{a.pm25_threshold} µg/m³</b></div>
                <Slider data-testid="pm25-threshold-slider" min={15} max={250} step={5} value={[a.pm25_threshold]} onValueChange={([v]) => setA({ ...a, pm25_threshold: v })} />
              </div>
            </div>
          </div>

          <div className="vh-card p-6" data-testid="channels-card">
            <h3 className="font-display text-lg font-bold text-emerald-950">Delivery channels</h3>
            <p className="mb-4 mt-1 flex items-start gap-1.5 text-xs text-amber-800"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />Simulated in this demo: your preferences are saved, but no real messages are sent yet.</p>
            <div className="space-y-2">
              {CHANNELS.map(({ id, label, icon: Icon }) => (
                <div key={id} className="flex items-center justify-between rounded-xl border border-[#e5eee9] px-4 py-3">
                  <span className="flex items-center gap-3 text-sm font-medium text-slate-700"><span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><Icon className="h-4 w-4" /></span>{label}</span>
                  <Switch data-testid={`channel-${id}`} checked={!!a.channels[id]} onCheckedChange={(v) => setCh(id, v)} />
                </div>
              ))}
              <div className="flex items-center justify-between rounded-xl border border-[#e5eee9] px-4 py-3">
                <span className="text-sm font-medium text-slate-700">Morning daily digest</span>
                <Switch data-testid="daily-digest-switch" checked={a.daily_digest} onCheckedChange={(v) => setA({ ...a, daily_digest: v })} />
              </div>
            </div>
            <Button data-testid="save-alerts-button" disabled={!dirty} onClick={() => saveProfile({ ...profile, alerts: a }, "Alert preferences saved")} className="mt-5 rounded-xl bg-emerald-700 px-6 hover:bg-emerald-800">Save preferences</Button>
          </div>
        </div>

        <div className="vh-card p-6 lg:col-span-2" data-testid="alert-feed-card">
          <p className="vh-eyebrow">Active alerts</p>
          <h3 className="mb-4 flex items-center gap-2 font-display text-lg font-bold text-emerald-950"><BellRing className="h-5 w-5 text-emerald-600" />For {city.name}</h3>
          <div className="space-y-3">
            {feed.map((f) => (
              <div key={f.id} data-testid={`alert-item-${f.id}`} className={`rounded-xl border p-4 ${f.level === "high" ? "border-red-200 bg-red-50/70" : f.level === "warn" ? "border-amber-200 bg-amber-50/70" : "border-emerald-200 bg-emerald-50/70"}`}>
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-950">{f.level !== "info" && <AlertTriangle className="h-4 w-4 text-amber-600" />}{f.title}</p>
                  <span className="text-[11px] text-slate-500">{f.when}</span>
                </div>
                <p className="mt-1 text-sm text-slate-600">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
