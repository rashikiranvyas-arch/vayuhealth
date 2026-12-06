import { useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Info, ShieldCheck, TriangleAlert, UserRound } from "lucide-react";
import { PageHeader } from "@/components/vayu/CitySelect";
import { useVayu } from "@/context/AppContext";
import { buildAdvisory } from "@/data/advisory";
import { SOURCES } from "@/data/evidence";

const NAMES = { pm25: "PM2.5", pm10: "PM10", no2: "NO₂", so2: "SO₂", o3: "O₃", co: "CO" };
const TRUST_CLS = { observed: "bg-emerald-100 text-emerald-800", modelled: "bg-amber-100 text-amber-800", stale: "bg-orange-100 text-orange-800", unavailable: "bg-slate-200 text-slate-700" };
const when = (ts) => (ts ? new Date(ts).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "unknown");

const SourceLink = ({ s, actionId }) => (
  <a href={s.url} target="_blank" rel="noopener noreferrer" data-testid={`evidence-link-${actionId}-${s.id}`} className="inline-flex items-center gap-1 text-emerald-800 underline underline-offset-2">
    {s.org}{s.date ? ` · ${s.date}` : " · date not stated on page"} <ExternalLink className="h-3 w-3" />
  </a>
);

const ActionCard = ({ a }) => (
  <li data-testid={`protection-action-${a.id}`} className="vh-card p-5">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="font-display text-base font-bold text-emerald-950">{a.title}</h3>
      {a.tag && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">{a.tag}</span>}
    </div>
    <p className="mt-1.5 text-sm text-slate-700">{a.detail}</p>
    <p className="mt-2 text-sm text-slate-600" data-testid={`protection-why-${a.id}`}><b className="text-emerald-900">Why this applies: </b>{a.why}</p>
    <div className="mt-3 space-y-1 border-t border-[#e5eee9] pt-3 text-xs text-slate-600">
      {a.src.map((id) => (
        <p key={id} data-testid={`protection-evidence-${a.id}-${id}`}>
          <b>{SOURCES[id].quality}:</b> <SourceLink s={SOURCES[id]} actionId={a.id} />
        </p>
      ))}
      <p data-testid={`protection-limit-${a.id}`}><b>Limitation:</b> {[a.limit, ...a.src.map((id) => SOURCES[id].limit)].filter(Boolean).join(" ")}</p>
    </div>
  </li>
);

export default function Protection() {
  const { city, summary, dataStatus, profile, user } = useVayu();
  const key = `vh_advisory_personal_${user?.id || user?.email || "anon"}`;
  const [usePersonal, setUsePersonal] = useState(() => localStorage.getItem(key) !== "off");
  const toggle = (v) => { setUsePersonal(v); localStorage.setItem(key, v ? "on" : "off"); };
  const adv = buildAdvisory({ summary, dataStatus, profile, usePersonal });
  const { trust } = adv;

  return (
    <div data-testid="protection-page">
      <PageHeader eyebrow="Health advisory" title="Your Personal Air Protection" subtitle={`Practical ways to reduce your exposure in ${city.name}, based on today's air.`} />

      <div className="vh-card mb-5 p-6" data-testid="protection-summary">
        <div className="flex flex-wrap items-center gap-2">
          <span data-testid="protection-trust-badge" className={`rounded-full px-3 py-1 text-xs font-semibold ${TRUST_CLS[trust.state]}`}>{trust.label}</span>
          {adv.aqi != null && <span data-testid="protection-category" className="rounded-full px-3 py-1 text-xs font-semibold" style={{ background: adv.band.bg, color: adv.band.text, border: `1px solid ${adv.band.border}` }}>{adv.band.label} · AQI {adv.aqi}</span>}
          {adv.aqi != null && <span data-testid="protection-dominant" className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">Main pollutant: {adv.dominant ? NAMES[adv.dominant] : "not reported"}</span>}
        </div>
        <dl className="mt-4 grid gap-3 text-sm text-slate-600 sm:grid-cols-3">
          <div><dt className="vh-eyebrow">Location</dt><dd data-testid="protection-location" className="font-semibold text-emerald-950">{city.name}</dd></div>
          <div><dt className="vh-eyebrow">Reading source</dt><dd data-testid="protection-source" className="font-semibold text-emerald-950">{summary?.aqi != null ? `${summary.kind === "observed" ? "Observed" : "Modelled"} · ${summary.station || summary.provider}` : "Unavailable"}</dd></div>
          <div><dt className="vh-eyebrow">Reading time</dt><dd data-testid="protection-updated" className="font-semibold text-emerald-950">{summary?.aqi != null ? when(summary.timestamp) : "—"}</dd></div>
        </dl>
        <p data-testid="protection-trust-note" className="mt-4 flex gap-2 text-sm text-slate-600"><Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />{trust.note}</p>
        {adv.notices.filter((n) => n !== trust.note).map((n, i) => (
          <p key={i} data-testid={`protection-notice-${i}`} className="mt-2 flex gap-2 text-sm text-amber-800"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />{n}</p>
        ))}
      </div>

      <div className="vh-card mb-5 flex flex-wrap items-center justify-between gap-3 p-5" data-testid="protection-personal">
        <div className="flex items-start gap-3">
          <UserRound className="mt-0.5 h-5 w-5 text-emerald-700" />
          <div className="text-sm text-slate-600">
            <p className="font-semibold text-emerald-950">Personalisation is optional and private</p>
            <p data-testid="protection-groups">{adv.groups.length ? `Using: ${adv.groups.map((g) => g.label).join(", ")}.` : usePersonal ? "No health details saved, showing guidance for everyone." : "Off, showing guidance for everyone."}</p>
            <p>Your health details stay in your account and are never shown to others. <Link to="/dashboard/profile" data-testid="protection-edit-profile" className="font-semibold text-emerald-800 underline">Edit in Profile</Link></p>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" data-testid="protection-personal-toggle" checked={usePersonal} onChange={(e) => toggle(e.target.checked)} /> Use my health profile
        </label>
      </div>

      <ul className="grid gap-4 lg:grid-cols-2" data-testid="protection-actions">
        {adv.actions.map((a) => <ActionCard key={a.id} a={a} />)}
      </ul>

      <div className="vh-card mt-5 p-5 text-sm text-slate-600" data-testid="protection-disclaimer">
        <p className="mb-1 flex items-center gap-2 font-semibold text-emerald-950"><ShieldCheck className="h-4 w-4 text-emerald-700" />Important</p>
        This is general exposure-reduction information, not a diagnosis, treatment or medical advice. No step gives complete protection. If you feel unwell or have a medical condition, follow your doctor's advice.
        <p className="mt-2" data-testid="protection-evidence-note">Evidence used: government and WHO public-health guidance. No peer-reviewed trials are cited, so the guidance reflects official recommendations, not proof of benefit for any individual.</p>
      </div>
    </div>
  );
}
