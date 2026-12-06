import { Cigarette, CheckCircle2, AlertTriangle, XCircle, Clock3, ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/vayu/CitySelect";
import { DemoNotice } from "@/components/vayu/brand";
import { EvidenceAdvice } from "@/components/vayu/EvidenceAdvice";
import { useVayu } from "@/context/AppContext";
import { bestWindow, getBand, getRisk } from "@/data/aqi";
import { SYMPTOMS, getActivityGuide } from "@/data/precautions";

const STATUS = {
  Safe: { icon: CheckCircle2, cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  Caution: { icon: AlertTriangle, cls: "bg-amber-50 text-amber-800 border-amber-200" },
  Avoid: { icon: XCircle, cls: "bg-red-50 text-red-800 border-red-200" },
};

const COHORTS = [
  { id: "healthy", label: "Healthy adults", profile: { age_group: "adult", conditions: [] } },
  { id: "children", label: "Children", profile: { age_group: "child", conditions: [] } },
  { id: "seniors", label: "Older adults", profile: { age_group: "senior", conditions: [] } },
  { id: "asthma", label: "Asthma / COPD", profile: { age_group: "adult", conditions: ["asthma"] } },
  { id: "pregnant", label: "Pregnancy", profile: { age_group: "pregnant", conditions: [] } },
];

export default function HealthInsights() {
  const { city, current, forecast, profile, risk, summary, dataStatus, user, location } = useVayu();
  const guide = getActivityGuide(current.aqi);
  const win = bestWindow(forecast, 2, 24);
  const cigs = (current.pm25 / 22).toFixed(1);

  return (
    <div>
      <PageHeader eyebrow="Health insights" title="What today's air means for you" subtitle={`Exposure, risk by group and safe activity guidance for ${city.name}.`} />
      <DemoNotice className="mb-6" />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="vh-card p-6" data-testid="exposure-card">
          <p className="vh-eyebrow">Daily exposure equivalent</p>
          <div className="mt-3 flex items-center gap-4">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-800"><Cigarette className="h-7 w-7" /></span>
            <div>
              <p className="font-display text-4xl font-extrabold text-emerald-950">{cigs}</p>
              <p className="text-sm text-slate-500">cigarette-equivalents / 24h</p>
            </div>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-slate-500">A popular rule of thumb (about 22 µg/m³ of PM2.5 ≈ one cigarette a day). This is an illustrative estimate, not a clinical measure.</p>
        </div>

        <div className="vh-card p-6" data-testid="your-risk-card">
          <p className="vh-eyebrow">Your risk</p>
          <p className="mt-3 font-display text-4xl font-extrabold" style={{ color: risk.color }}>{risk.label}</p>
          <p className="mt-2 text-sm text-slate-600">Score {risk.score}/100 for {profile.display_name || "your profile"} based on AQI {current.aqi} ({getBand(current.aqi).label}).</p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-emerald-50"><div className="h-full rounded-full transition-all duration-700" style={{ width: `${risk.score}%`, background: risk.color }} /></div>
        </div>

        <div className="vh-card bg-gradient-to-br from-emerald-900 to-emerald-700 p-6 text-white" data-testid="best-time-card">
          <p className="font-mono text-[11px] uppercase tracking-widest text-emerald-200">Best time to go out</p>
          <Clock3 className="mt-3 h-6 w-6 text-emerald-200" />
          <p className="mt-2 font-display text-2xl font-bold">{win.start.dayLabel} {win.start.label} – {win.end.label}</p>
          <p className="mt-1 text-sm text-emerald-100">Lowest pollution in the next 24 hours (AQI ≈ {win.avg}). Plan walks and workouts here.</p>
        </div>
      </div>

      <div className="vh-card mt-6 p-6" data-testid="cohort-risk-card">
        <p className="vh-eyebrow">Risk by group</p>
        <h3 className="mb-4 font-display text-lg font-bold text-emerald-950">Who should take extra care?</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {COHORTS.map((c) => {
            const r = getRisk(current.aqi, { ...c.profile, activity_level: "moderate" });
            return (
              <div key={c.id} data-testid={`cohort-${c.id}`} className="rounded-xl border border-[#e5eee9] p-4">
                <p className="text-sm font-semibold text-emerald-950">{c.label}</p>
                <p className="mt-1 font-display text-2xl font-extrabold" style={{ color: r.color }}>{r.label}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-emerald-50"><div className="h-full rounded-full" style={{ width: `${r.score}%`, background: r.color }} /></div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-5">
        <div className="vh-card p-6 lg:col-span-2" data-testid="activity-guide-card">
          <p className="vh-eyebrow">Activity guide</p>
          <h3 className="mb-4 font-display text-lg font-bold text-emerald-950">Right now in {city.name}</h3>
          <ul className="space-y-2">
            {guide.map((g) => {
              const S = STATUS[g.status];
              return (
                <li key={g.name} data-testid={`activity-${g.name.toLowerCase().replace(/[^a-z]+/g, "-")}`} className="flex items-center justify-between rounded-xl border border-[#e5eee9] px-3 py-2.5 text-sm">
                  <span className="text-slate-700">{g.name}</span>
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${S.cls}`}><S.icon className="h-3.5 w-3.5" />{g.status}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="vh-card p-6 lg:col-span-3" data-testid="symptoms-card">
          <p className="vh-eyebrow">Symptoms to watch</p>
          <h3 className="mb-4 font-display text-lg font-bold text-emerald-950">When to take action</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {SYMPTOMS.map((s, i) => (
              <div key={s.level} className={`rounded-xl border p-4 ${i === 2 ? "border-red-200 bg-red-50/60" : "border-[#e5eee9]"}`}>
                <p className={`mb-2 flex items-center gap-1.5 text-sm font-semibold ${i === 2 ? "text-red-800" : "text-emerald-950"}`}>{i === 2 && <ShieldAlert className="h-4 w-4" />}{s.level}</p>
                <ul className="space-y-1.5 text-sm text-slate-600">{s.items.map((t) => <li key={t}>• {t}</li>)}</ul>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-500">VayuHealth gives general information, not a diagnosis. Seek medical help for severe or worsening symptoms.</p>
        </div>
      </div>

      <div className="vh-card mt-6 p-6" data-testid="insights-precautions-card">
        <p className="vh-eyebrow">Precautions</p>
        <h3 className="mb-4 font-display text-lg font-bold text-emerald-950">Protect yourself and your family</h3>
        <EvidenceAdvice city={city} summary={summary} dataStatus={dataStatus} profile={profile} user={user} location={location} windowText={`${win.start.dayLabel} ${win.start.label} – ${win.end.label}`} />
      </div>
    </div>
  );
}
