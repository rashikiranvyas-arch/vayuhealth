import { useState } from "react";
import { Link } from "react-router-dom";
import { AirVent, Car, CheckCircle2, ChevronDown, Clock3, ExternalLink, Footprints, HeartPulse, House, Info, LocateFixed, ShieldAlert, ShieldCheck, Stethoscope, TriangleAlert, Users, Wind } from "lucide-react";
import { buildAdvisory, NAMES } from "@/data/advisory";
import { SOURCES } from "@/data/evidence";

const TRUST_CLS = { observed: "bg-emerald-100 text-emerald-800", modelled: "bg-amber-100 text-amber-800", stale: "bg-orange-100 text-orange-800", unavailable: "bg-slate-200 text-slate-700" };
const when = (ts) => (ts ? new Date(ts).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "unknown");

const ICONS = { normal: CheckCircle2, exertion: Footprints, traffic: Car, timing: Clock3, ac: Wind, mask: ShieldCheck, "mask-no": ShieldCheck, "mask-gas": ShieldAlert, purifier: AirVent, indoor: House, "care-plan": Stethoscope, vulnerable: Users, symptoms: HeartPulse };
const ACCENT = { normal: "emerald", "mask-no": "emerald", exertion: "amber", traffic: "amber", timing: "amber", ac: "amber", mask: "orange", "mask-gas": "orange", purifier: "sky", indoor: "sky", "care-plan": "violet", vulnerable: "violet", symptoms: "red" };
const ACCENT_CLS = { emerald: "bg-emerald-100 text-emerald-700", amber: "bg-amber-100 text-amber-700", orange: "bg-orange-100 text-orange-700", sky: "bg-sky-100 text-sky-700", violet: "bg-violet-100 text-violet-700", red: "bg-red-100 text-red-700" };

const Action = ({ a, open, onToggle }) => {
  const Icon = ICONS[a.id] || Info;
  return (
    <li data-testid={`advice-${a.id}`} className="rounded-xl border border-[#e5eee9] bg-white p-4 transition-shadow duration-200 hover:shadow-sm">
      <div className="flex items-start gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${ACCENT_CLS[ACCENT[a.id] || "emerald"]}`}><Icon className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-display text-sm font-bold text-emerald-950">{a.title}</h4>
            {a.tag && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">{a.tag}</span>}
          </div>
          <p className="mt-1.5 text-sm text-slate-700" data-testid={`advice-what-${a.id}`}><b className="text-emerald-900">What to do: </b>{a.detail}</p>
          <button type="button" onClick={onToggle} aria-expanded={open} data-testid={`advice-toggle-${a.id}`} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline">
            {open ? "Hide why & evidence" : "Why & evidence"} <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>
      {open && (
        <div className="vh-rise mt-3 space-y-2 border-t border-[#e5eee9] pt-3 text-xs text-slate-600" data-testid={`advice-details-${a.id}`}>
          <p className="text-sm text-slate-600" data-testid={`advice-why-${a.id}`}><b className="text-emerald-900">Why: </b>{a.why}</p>
          {a.src.map((id) => {
            const s = SOURCES[id];
            return (
              <p key={id} data-testid={`advice-evidence-${a.id}-${id}`}>
                <b>Evidence ({s.quality}):</b> {s.title}.{" "}
                <a href={s.url} target="_blank" rel="noopener noreferrer" data-testid={`advice-link-${a.id}-${id}`} className="inline-flex items-center gap-1 text-emerald-800 underline underline-offset-2">
                  {s.org}{s.date ? ` · ${s.date}` : " · date not stated on page"} <ExternalLink className="h-3 w-3" />
                </a>
              </p>
            );
          })}
          <p data-testid={`advice-limit-${a.id}`}><b>Limitation:</b> {[a.limit, ...a.src.map((id) => SOURCES[id].limit)].filter(Boolean).join(" ")}</p>
        </div>
      )}
    </li>
  );
};

export const EvidenceAdvice = ({ city, summary, dataStatus, profile, user, location, windowText }) => {
  const key = `vh_advisory_personal_${user?.id || user?.email || "anon"}`;
  const [on, setOn] = useState(() => localStorage.getItem(key) !== "off");
  const toggle = (v) => { setOn(v); localStorage.setItem(key, v ? "on" : "off"); };
  const [openIds, setOpenIds] = useState([]);
  const adv = buildAdvisory({ summary, dataStatus, profile, usePersonal: on, windowText });
  const { trust } = adv;
  const allOpen = adv.actions.every((a) => openIds.includes(a.id));
  const flip = (id) => setOpenIds((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  return (
    <div className="mt-6 border-t border-[#e5eee9] pt-5" data-testid="evidence-advice">
      <p className="vh-eyebrow">Evidence-based recommendations</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span data-testid="advice-trust-badge" className={`rounded-full px-3 py-1 text-xs font-semibold ${TRUST_CLS[trust.state]}`}>{trust.label}</span>
        {adv.aqi != null && <span data-testid="advice-category" className="rounded-full px-3 py-1 text-xs font-semibold" style={{ background: adv.band.bg, color: adv.band.text, border: `1px solid ${adv.band.border}` }}>CPCB {adv.band.label} · AQI {adv.aqi}</span>}
        {adv.aqi != null && <span data-testid="advice-dominant" className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">Main pollutant: {adv.dominant ? NAMES[adv.dominant] : "not reported"}</span>}
      </div>
      <p className="mt-3 flex items-center gap-2 text-sm text-slate-600" data-testid="advice-location">
        <LocateFixed className="h-4 w-4 text-emerald-700" />
        {city.name}{location?.source === "gps" ? " (your detected location)" : " (selected city)"}
        {summary?.aqi != null && <> · {summary.kind === "observed" ? "Measured" : "Modelled"} by {summary.station || summary.provider} · {when(summary.timestamp)}</>}
      </p>
      <p data-testid="advice-trust-note" className="mt-2 flex gap-2 text-sm text-slate-600"><Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />{trust.note}</p>
      {adv.notices.filter((n) => n !== trust.note).map((n, i) => (
        <p key={i} data-testid={`advice-notice-${i}`} className="mt-1.5 flex gap-2 text-sm text-amber-800"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />{n}</p>
      ))}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/60 px-3 py-2 text-xs text-slate-600" data-testid="advice-personal">
        <span data-testid="advice-groups">{adv.groups.length ? `Personalised using: ${adv.groups.map((g) => g.label).join(", ")}.` : "Optional: add health details in your profile to personalise. They stay private to your account."} <Link to="/dashboard/profile" data-testid="advice-edit-profile" className="font-semibold text-emerald-800 underline">Edit profile</Link></span>
        <label className="flex items-center gap-2 font-medium text-slate-700"><input type="checkbox" data-testid="advice-personal-toggle" checked={on} onChange={(e) => toggle(e.target.checked)} />Use my health profile</label>
      </div>
      <div className="mt-4 flex items-center justify-between">
        <p className="text-xs text-slate-500" data-testid="advice-count">{adv.actions.length} recommendations for your air today</p>
        <button type="button" data-testid="advice-expand-all" onClick={() => setOpenIds(allOpen ? [] : adv.actions.map((a) => a.id))} className="text-xs font-semibold text-emerald-800 hover:underline">{allOpen ? "Collapse all" : "Expand all evidence"}</button>
      </div>
      <ul className="mt-2 grid gap-3 lg:grid-cols-2" data-testid="advice-list">{adv.actions.map((a) => <Action key={a.id} a={a} open={openIds.includes(a.id)} onToggle={() => flip(a.id)} />)}</ul>
      <p className="mt-4 text-xs text-slate-500" data-testid="advice-disclaimer">General exposure-reduction information, not a diagnosis, treatment or medical advice. No step gives complete protection. Sources are government and WHO public-health guidance; no peer-reviewed trials are cited. Follow your doctor's advice if you feel unwell.</p>
    </div>
  );
};
