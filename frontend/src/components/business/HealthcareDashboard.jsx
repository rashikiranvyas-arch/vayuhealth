import { useState } from "react";
import { BadgeCheck, Clock, Download, Eye, Hospital, MapPinned, Phone, Printer, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { AqiPill, downloadFile, ErrorBox, fmtDay, KindBadge, LocationPicker, Section, SourcesList, Spinner, useLoad } from "@/components/business/common";
import { AreaMap, BandDistribution, PatternSection, StatCard, SummaryCard } from "@/components/business/Charts";
import { BillingPanel } from "@/components/business/Billing";

const TYPES = [["doctor", "Individual doctor"], ["dispensary", "Dispensary"], ["clinic", "Clinic"], ["respiratory_clinic", "Respiratory / chest clinic"], ["hospital", "Hospital"]];
const PLAN_TYPES = { doctor: ["doctor", "dispensary"], dispensary: ["doctor", "dispensary"] };
const typesFor = (orgType) => TYPES.filter(([v]) => (PLAN_TYPES[orgType] || ["clinic", "respiratory_clinic", "hospital"]).includes(v));
const LEVEL_STYLE = { High: "bg-red-100 text-red-800", Elevated: "bg-orange-100 text-orange-800", Typical: "bg-amber-50 text-amber-800", Low: "bg-emerald-50 text-emerald-800", Unknown: "bg-slate-100 text-slate-600" };

const VerificationBadge = ({ v }) => {
  const map = { verified: ["bg-emerald-50 border-emerald-200 text-emerald-800", BadgeCheck, "Verified"], pending: ["bg-amber-50 border-amber-200 text-amber-800", Clock, "Pending admin review"], rejected: ["bg-red-50 border-red-200 text-red-800", XCircle, "Not approved"] };
  const [cls, Icon, text] = map[v?.status] || map.pending;
  return <span data-testid="verification-status" data-status={v?.status} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${cls}`}><Icon className="h-3.5 w-3.5" />{text}</span>;
};

export const FacilityForm = ({ facility, orgType, onSaved }) => {
  const f = facility || {};
  const [form, setForm] = useState({
    name: f.name || "", facility_type: f.facility_type || typesFor(orgType).find(([v]) => v === orgType)?.[0] || typesFor(orgType)[0][0], specialties: (f.specialties || []).join(", "), address: f.address || "",
    phone: f.phone || "", website: f.website || "", hours: f.hours || "", emergency: !!f.emergency, registration_number: f.registration_number || "",
    registration_authority: f.registration_authority || "",
  });
  const [loc, setLoc] = useState(f.lat != null ? { lat: f.lat, lng: f.lng } : null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e?.target ? e.target.value : e }));
  const save = async (e) => {
    e.preventDefault();
    if (!loc) { toast.error("Set the facility location"); return; }
    setBusy(true);
    try {
      const r = await api.put("/business/facility", { ...form, specialties: form.specialties.split(",").map((s) => s.trim()).filter(Boolean), lat: loc.lat, lng: loc.lng });
      toast.success(r.reverification ? "Saved. Your listing will be reviewed by a VayuHealth admin." : "Saved");
      onSaved?.(r.facility);
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const field = (k, label, props = {}) => (
    <div className="space-y-1.5"><Label htmlFor={`fac-${k}`}>{label}</Label><Input id={`fac-${k}`} data-testid={`facility-${k}`} value={form[k]} onChange={set(k)} className="h-10 rounded-xl" {...props} /></div>
  );
  return (
    <form onSubmit={save} data-testid="facility-form" className="grid gap-4 md:grid-cols-2">
      {field("name", "Facility name", { required: true })}
      <div className="space-y-1.5">
        <Label htmlFor="fac-type">Facility type</Label>
        <select id="fac-type" data-testid="facility-type" value={form.facility_type} onChange={set("facility_type")} className="h-10 w-full rounded-xl border border-input bg-white px-3 text-sm">
          {typesFor(orgType).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <p className="text-[11px] text-slate-500">{PLAN_TYPES[orgType] ? "Doctor / Dispensary plan. Clinics and hospitals need the Clinic / Hospital plan." : "Clinic / Hospital plan."}</p>
      </div>
      {field("specialties", "Specialties (comma separated)", { placeholder: "Pulmonology, Asthma care, General medicine" })}
      {field("phone", "Public contact phone", { required: true })}
      <div className="md:col-span-2">{field("address", "Full address", { required: true })}</div>
      {field("website", "Website (optional)")}
      {field("hours", "Opening hours (optional)", { placeholder: "Mon–Sat 9:00–19:00" })}
      {field("registration_number", "Registration number", { required: true, placeholder: "e.g. NMC/State council reg. or clinical establishment reg." })}
      {field("registration_authority", "Registering authority", { required: true, placeholder: "e.g. Delhi Medical Council" })}
      <label className="flex items-center gap-2 text-sm text-slate-700 md:col-span-2"><Checkbox data-testid="facility-emergency" checked={form.emergency} onCheckedChange={(v) => setForm((p) => ({ ...p, emergency: !!v }))} />24×7 emergency department</label>
      <div className="md:col-span-2"><Label className="mb-1.5 block">Facility location</Label><LocationPicker value={loc} onChange={setLoc} testId="facility-location" /></div>
      <p className="text-xs text-slate-500 md:col-span-2">Changing the name, type, address, location or registration details sends the listing back for admin review. Users only see listings that are verified and on an active plan.</p>
      <div className="md:col-span-2"><Button type="submit" data-testid="facility-save" disabled={busy} className="rounded-xl bg-emerald-800 hover:bg-emerald-900">{busy ? "Saving…" : "Save facility"}</Button></div>
    </form>
  );
};

const Insights = () => {
  const { data: d, loading, error, reload } = useLoad("/business/healthcare/insights");
  if (loading) return <Spinner text="Loading service-area air quality…" testId="healthcare-loading" />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const st = d.stations;
  const all = [...st.stations, ...d.model_cells];
  return (
    <div className="space-y-6" data-testid="healthcare-insights">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Service area: <b className="text-emerald-950">{d.area.radius_km} km</b> around {d.facility.name} · generated {new Date(d.generated_at).toLocaleString("en-IN")}</p>
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" size="sm" data-testid="healthcare-report-download" className="rounded-xl" onClick={() => downloadFile("/business/healthcare/report.csv", "area-report.csv").catch((e) => toast.error(e.message))}><Download className="mr-1.5 h-4 w-4" />CSV report</Button>
          <Button variant="outline" size="sm" className="rounded-xl" onClick={() => window.print()}><Printer className="mr-1.5 h-4 w-4" />Print / PDF</Button>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard summary={d.summary} title="Air quality at your facility" />
        <StatCard testId="visibility-impressions" label="Shown to nearby users" value={d.visibility.totals.impressions} hint="Times your verified listing appeared in Nearby Care (30 days)" />
        <StatCard testId="visibility-actions" label="Directions · calls" value={`${d.visibility.totals.directions} · ${d.visibility.totals.call}`} hint="Taps on Directions and Call (30 days)" />
        <StatCard testId="area-interest" label="Care searches in your area" value={d.area_interest.total ?? (d.area_interest.suppressed ? "< 5" : "0")} hint={d.area_interest.label} />
      </div>
      {!d.visibility.listed && (
        <div data-testid="listing-hidden-note" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Your listing is not visible to users yet: it needs admin verification{d.visibility.verification?.status === "rejected" ? " (it was not approved — update your details)" : ""}.</div>
      )}

      <div className="grid gap-6 xl:grid-cols-5">
        <Section title="Locality-wise AQI distribution" eyebrow="Your service area" testId="locality-distribution" className="xl:col-span-3"
          right={<div className="flex gap-1.5">{st.stations.length > 0 && <KindBadge kind="observed" />}<KindBadge kind="modelled" /></div>}>
          <AreaMap center={d.area} radiusKm={d.area.radius_km} stations={st.stations} cells={d.model_cells} label={d.facility.name} />
          {all.length > 0 && <div className="mt-4"><BandDistribution items={all} /></div>}
          <p className="mt-3 text-xs text-slate-500">Filled dots = ground stations (observed). Dashed rings = CAMS model cells (~44 km grid): neighbourhoods inside one model cell share one modelled value, so real street-level differences come only from stations.</p>
        </Section>
        <Section title="High-pollution neighbourhoods" eyebrow="Ranked by AQI" testId="high-pollution-list" className="xl:col-span-2">
          {st.status !== "ok" && (
            <p data-testid="stations-status" className="mb-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              {st.status === "not_configured" ? "Ground-station data is not connected yet, so neighbourhood ranking uses model cells only." : "No ground station with fresh data inside your service area."}
            </p>
          )}
          <ul className="divide-y divide-[#eef3f0]">
            {st.stations.slice(0, 6).map((s) => (
              <li key={s.name} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0"><b className="block truncate text-emerald-950">{s.name.split(",")[0]}</b><span className="text-xs text-slate-500">{s.distance_km} km · observed {new Date(s.observed_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}{s.provisional ? " · provisional (<16 h)" : ""}</span></span>
                <AqiPill aqi={s.aqi} category={s.category} />
              </li>
            ))}
            {d.model_cells.slice(0, st.stations.length ? 3 : 6).map((c) => (
              <li key={`${c.grid_lat}${c.grid_lng}`} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span><b className="text-emerald-950">{c.covers.join(" / ")}</b><span className="block text-xs text-slate-500">Model cell {c.grid_lat.toFixed(2)}, {c.grid_lng.toFixed(2)} · PM2.5 {c.pm25}</span></span>
                <AqiPill aqi={c.aqi} category={c.category} />
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <PatternSection trends={d.trends} />

      <Section title="Respiratory-service demand indicator" eyebrow="Estimate · relative, not a patient count" testId="demand-indicator" right={<KindBadge kind="estimate" />}>
        {d.demand.status !== "ok" ? <p className="text-sm text-slate-500">Not enough history to compute a baseline.</p> : (
          <>
            <p className="text-sm text-slate-700">{d.demand.label} Baseline: <b>{d.demand.baseline_pm25} µg/m³</b> (median of {d.demand.baseline_days} days).</p>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {d.demand.days.slice(-14).map((x) => (
                <div key={x.date} data-testid="demand-day" className="rounded-xl border border-[#e5eee9] p-2.5 text-center">
                  <p className="text-[11px] text-slate-500">{fmtDay(x.date)}</p>
                  <p className="font-display text-lg font-bold text-emerald-950">{x.index ?? "—"}</p>
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${LEVEL_STYLE[x.level]}`}>{x.level}</span>
                  <p className="mt-1 text-[10px] uppercase tracking-wide text-slate-400">{x.kind === "forecast" ? "forecast" : x.kind === "mixed" ? "today" : "past"}</p>
                </div>
              ))}
            </div>
            <details className="mt-4 text-xs text-slate-600"><summary className="cursor-pointer font-semibold text-emerald-900">How this is calculated and its limits</summary>
              <p className="mt-2">{d.demand.method}</p><p className="mt-2">{d.demand.evidence}</p>
              <p className="mt-2">Sources: {Object.values(d.evidence_sources).map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="mr-3 underline">{s.org} ({s.date})</a>)}</p>
            </details>
          </>
        )}
      </Section>
      <SourcesList sources={d.sources} />
    </div>
  );
};

export const HealthcareDashboard = ({ me, reload }) => {
  const active = ["active", "expiring"].includes(me.subscription.status);
  const [tab, setTab] = useState(!me.facility ? "facility" : active ? "insights" : "billing");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="mb-6 print:hidden">
        <TabsTrigger value="insights" data-testid="tab-insights" disabled={!active || !me.facility}><MapPinned className="mr-1.5 h-4 w-4" />Area insights</TabsTrigger>
        <TabsTrigger value="facility" data-testid="tab-facility"><Hospital className="mr-1.5 h-4 w-4" />Facility & listing</TabsTrigger>
        <TabsTrigger value="billing" data-testid="tab-billing"><Eye className="mr-1.5 h-4 w-4" />Plan & billing</TabsTrigger>
      </TabsList>
      <TabsContent value="insights">{active && me.facility ? <Insights /> : null}</TabsContent>
      <TabsContent value="facility">
        <Section title="Facility details" eyebrow="Shown to nearby users once verified" right={me.facility && <VerificationBadge v={me.facility.verification} />}>
          {me.facility?.verification?.note && <p className="mb-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">Admin note: {me.facility.verification.note}</p>}
          <FacilityForm facility={me.facility} orgType={me.org.org_type} onSaved={() => { reload(); setTab(active ? "insights" : "billing"); }} />
          {me.facility?.phone && <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Phone className="h-3.5 w-3.5" />Patients contact you directly; VayuHealth never receives patient details.</p>}
        </Section>
      </TabsContent>
      <TabsContent value="billing"><BillingPanel me={me} onPaid={reload} /></TabsContent>
    </Tabs>
  );
};
