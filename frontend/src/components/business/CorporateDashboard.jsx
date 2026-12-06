import { useState } from "react";
import { Building2, Download, Factory, Lock, Pencil, Plus, Printer, ShieldCheck, Trash2, Users, Wind } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { getBand } from "@/data/aqi";
import { AqiPill, downloadFile, ErrorBox, fmtDay, fmtTime, KindBadge, LocationPicker, Section, SourcesList, Spinner, useLoad } from "@/components/business/common";
import { PatternSection, StatCard, SummaryCard } from "@/components/business/Charts";
import { BillingPanel } from "@/components/business/Billing";

const DEFAULT_SHIFTS = [{ name: "Morning", start: "06:00", end: "14:00", workers: "" }, { name: "Evening", start: "14:00", end: "22:00", workers: "" }];

const WorkplaceForm = ({ initial, onDone }) => {
  const [form, setForm] = useState({
    name: initial?.name || "", address: initial?.address || "", workers: initial?.workers ?? "", outdoor_share: initial?.outdoor_share ?? 30, alert_aqi: initial?.alert_aqi ?? 201,
  });
  const [shifts, setShifts] = useState(initial?.shifts?.map((s) => ({ ...s, workers: s.workers ?? "" })) || DEFAULT_SHIFTS);
  const [loc, setLoc] = useState(initial ? { lat: initial.lat, lng: initial.lng } : null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const setShift = (i, k) => (e) => setShifts((p) => p.map((s, j) => (j === i ? { ...s, [k]: e.target.value } : s)));
  const submit = async (e) => {
    e.preventDefault();
    if (!loc) { toast.error("Set the workplace location"); return; }
    setBusy(true);
    const body = { ...form, workers: Number(form.workers || 0), outdoor_share: Number(form.outdoor_share), alert_aqi: Number(form.alert_aqi), lat: loc.lat, lng: loc.lng,
      shifts: shifts.map((s) => ({ name: s.name, start: s.start, end: s.end, workers: s.workers === "" ? null : Number(s.workers) })) };
    try {
      if (initial) await api.put(`/business/workplaces/${initial.id}`, body); else await api.post("/business/workplaces", body);
      toast.success(initial ? "Workplace updated" : "Workplace added");
      onDone?.();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} data-testid="workplace-form" className="grid gap-4 md:grid-cols-2">
      <div className="space-y-1.5"><Label>Workplace name</Label><Input data-testid="workplace-name" required value={form.name} onChange={set("name")} className="h-10 rounded-xl" placeholder="e.g. Plant 1, Okhla" /></div>
      <div className="space-y-1.5"><Label>Address (optional)</Label><Input data-testid="workplace-address" value={form.address} onChange={set("address")} className="h-10 rounded-xl" /></div>
      <div className="space-y-1.5"><Label>Number of workers</Label><Input data-testid="workplace-workers" type="number" min="0" required value={form.workers} onChange={set("workers")} className="h-10 rounded-xl" /></div>
      <div className="space-y-1.5"><Label>Share working outdoors (%)</Label><Input data-testid="workplace-outdoor" type="number" min="0" max="100" value={form.outdoor_share} onChange={set("outdoor_share")} className="h-10 rounded-xl" /></div>
      <div className="space-y-1.5 md:col-span-2">
        <Label>Alert me when AQI reaches</Label>
        <select data-testid="workplace-alert" value={form.alert_aqi} onChange={set("alert_aqi")} className="h-10 w-full rounded-xl border border-input bg-white px-3 text-sm">
          <option value={101}>101 · Moderate</option><option value={201}>201 · Poor (recommended)</option><option value={301}>301 · Very Poor</option><option value={401}>401 · Severe</option>
        </select>
      </div>
      <div className="md:col-span-2"><Label className="mb-1.5 block">Location</Label><LocationPicker value={loc} onChange={setLoc} testId="workplace-location" /></div>
      <div className="space-y-2 md:col-span-2">
        <Label>Shifts (local time, up to 4)</Label>
        {shifts.map((s, i) => (
          <div key={i} className="grid grid-cols-[1fr_88px_88px_90px_36px] items-center gap-2" data-testid={`shift-row-${i}`}>
            <Input value={s.name} onChange={setShift(i, "name")} required className="h-9 rounded-lg" placeholder="Name" data-testid={`shift-name-${i}`} />
            <Input type="time" value={s.start} onChange={setShift(i, "start")} required className="h-9 rounded-lg px-2" data-testid={`shift-start-${i}`} />
            <Input type="time" value={s.end} onChange={setShift(i, "end")} required className="h-9 rounded-lg px-2" data-testid={`shift-end-${i}`} />
            <Input type="number" min="0" value={s.workers} onChange={setShift(i, "workers")} className="h-9 rounded-lg" placeholder="Workers" data-testid={`shift-workers-${i}`} />
            <button type="button" aria-label="Remove shift" disabled={shifts.length === 1} onClick={() => setShifts((p) => p.filter((_, j) => j !== i))} className="grid h-9 place-items-center rounded-lg text-slate-400 hover:text-red-600 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        {shifts.length < 4 && <Button type="button" variant="outline" size="sm" className="rounded-lg" data-testid="add-shift" onClick={() => setShifts((p) => [...p, { name: "Night", start: "22:00", end: "06:00", workers: "" }])}><Plus className="mr-1 h-4 w-4" />Add shift</Button>}
      </div>
      <p className="flex gap-2 text-xs text-slate-500 md:col-span-2"><Lock className="h-4 w-4 shrink-0" />Only counts and shift times are stored. Do not enter employee names or health information.</p>
      <div className="md:col-span-2"><Button type="submit" disabled={busy} data-testid="workplace-save" className="rounded-xl bg-emerald-800 hover:bg-emerald-900">{busy ? "Saving…" : initial ? "Save changes" : "Add workplace"}</Button></div>
    </form>
  );
};

const RiskStrip = ({ hourly }) => (
  <div data-testid="risk-strip" className="flex gap-0.5 overflow-x-auto pb-1">
    {hourly.map((h) => {
      const b = getBand(h.aqi);
      return (
        <div key={h.ts} title={`${fmtTime(h.ts)}: AQI ${h.aqi} ${h.category} · risk ${h.risk}`} className="flex min-w-[34px] flex-col items-center">
          <div className="h-10 w-full rounded" style={{ background: b.color }} />
          <span className="mt-1 text-[10px] text-slate-500">{new Date(h.ts).toLocaleTimeString("en-IN", { hour: "numeric" })}</span>
        </div>
      );
    })}
  </div>
);

const WorkplaceInsights = ({ wid }) => {
  const { data: d, loading, error, reload } = useLoad(`/business/workplaces/${wid}/insights`);
  if (loading) return <Spinner text="Loading workplace air quality…" testId="workplace-loading" />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const r = d.risk;
  const past = d.shifts.filter((x) => x.kind !== "forecast");
  const fut = d.shifts.filter((x) => x.kind === "forecast");
  return (
    <div className="space-y-6" data-testid="workplace-insights">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600"><b className="text-emerald-950">{d.workplace.name}</b> · {d.workplace.workers} workers · {d.workplace.outdoor_share}% outdoors · generated {new Date(d.generated_at).toLocaleString("en-IN")}</p>
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" size="sm" className="rounded-xl" data-testid="workplace-report-download" onClick={() => downloadFile(`/business/workplaces/${wid}/report.csv`, "workplace-report.csv").catch((e) => toast.error(e.message))}><Download className="mr-1.5 h-4 w-4" />Workplace CSV</Button>
          <Button variant="outline" size="sm" className="rounded-xl" onClick={() => window.print()}><Printer className="mr-1.5 h-4 w-4" />Print / PDF</Button>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard summary={d.summary} title="Workplace AQI now" />
        <StatCard testId="worst-next24" label="Worst in next 24 h" value={r.worst_next24 ? r.worst_next24.aqi : "—"} hint={r.worst_next24 ? `${r.worst_next24.category} around ${fmtTime(r.worst_next24.ts)} · model forecast` : "Forecast unavailable"} />
        <StatCard testId="cleanest-window" label="Cleanest 3 h window" value={r.cleanest_window ? new Date(r.cleanest_window.start).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—"} hint={r.cleanest_window ? `to ${new Date(r.cleanest_window.end).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} · avg PM2.5 ${r.cleanest_window.pm25_avg} µg/m³ (forecast)` : ""} />
        <StatCard testId="poor-days" label="Poor-or-worse days (30 d)" value={Object.entries(d.trends.band_days).filter(([k]) => ["Poor", "Very Poor", "Severe"].includes(k)).reduce((a, [, v]) => a + v, 0)} hint="Days with modelled CPCB AQI above 200" />
      </div>

      <Section title="Pollution risk forecast" eyebrow="Next 24 hours, then by day" testId="risk-forecast" right={<KindBadge kind="forecast" />}>
        <RiskStrip hourly={r.hourly} />
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {r.daily.map((x) => (
            <div key={x.date} data-testid="risk-day" className="rounded-xl border border-[#e5eee9] p-3">
              <p className="text-xs text-slate-500">{fmtDay(x.date)}</p>
              <p className="mt-1 text-[10px] uppercase tracking-wide text-slate-400">Peak hourly AQI</p>
              <p><AqiPill aqi={x.max_aqi} category={x.category} /></p>
              <p className="mt-1 text-xs text-slate-600">Risk: <b>{x.risk}</b> · avg PM2.5 {x.mean_pm25}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">Day cards show the worst hour of each day (peak of the rolling 24h/8h CPCB AQI), so they can be higher than a whole-day average shown elsewhere. Open-Meteo CAMS model forecast. Model forecasts can miss local sources such as nearby construction or traffic.</p>
      </Section>

      <Section title="Shift-wise exposure report" eyebrow="Site-level, aggregated" testId="shift-exposure" right={<div className="flex gap-1.5"><KindBadge kind="modelled" /><KindBadge kind="forecast" /></div>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-2">Date</th><th>Shift</th><th>Type</th><th>Avg PM2.5</th><th>Avg PM10</th><th>Peak AQI</th><th>Hours ≥ Poor</th><th>Worker-hours ≥ Poor</th></tr></thead>
            <tbody className="divide-y divide-[#eef3f0]">
              {[...fut, ...past.slice().reverse()].map((x) => (
                <tr key={`${x.date}${x.shift_id}`} data-testid="shift-row">
                  <td className="py-2">{fmtDay(x.date)}</td><td>{x.shift} <span className="text-xs text-slate-400">{x.start}–{x.end}</span></td>
                  <td>{x.kind === "forecast" ? <KindBadge kind="forecast" /> : x.kind === "in_progress" ? <span className="text-xs text-slate-500">in progress</span> : <span className="text-xs text-slate-500">past</span>}</td>
                  <td>{x.pm25_avg} µg/m³</td><td>{x.pm10_avg} µg/m³</td><td><AqiPill aqi={x.max_aqi} /></td><td>{x.hours_poor_or_worse}/{x.hours}</td><td>{x.worker_hours_poor_or_worse ?? <span className="text-xs text-slate-400">set shift workers</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">Shift averages are ambient outdoor concentrations at the site, not personal exposure measurements. Worker-hours = hours at Poor-or-worse × workers on that shift.</p>
      </Section>

      <Section title="Worker protection recommendations" eyebrow={`Based on ${d.recommendations.based_on || "current"} air (now or next 24 h)`} testId="worker-recommendations">
        <ul className="grid gap-3 md:grid-cols-2">
          {d.recommendations.items.map((x) => (
            <li key={x.id} data-testid={`rec-${x.id}`} className="rounded-xl border border-[#e5eee9] p-4">
              <p className="flex items-start gap-2 font-semibold text-emerald-950"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />{x.title}</p>
              <p className="mt-1 text-sm text-slate-600">{x.action}</p>
              <a href={x.source_detail.url} target="_blank" rel="noreferrer" className="mt-2 block text-xs text-emerald-800 underline">{x.source_detail.org}: {x.source_detail.title}{x.source_detail.date ? ` (${x.source_detail.date})` : ""}</a>
            </li>
          ))}
        </ul>
      </Section>

      <PatternSection trends={d.trends} />
      <p data-testid="privacy-note" className="flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"><Lock className="h-4 w-4 shrink-0" />{d.privacy}</p>
      <SourcesList sources={d.sources} />
    </div>
  );
};

const Workplaces = ({ active }) => {
  const { data, loading, error, reload } = useLoad("/business/workplaces");
  const [sel, setSel] = useState(null);
  const [edit, setEdit] = useState(null);
  if (loading) return <Spinner text="Loading workplaces…" />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const wps = data.workplaces;
  const current = wps.find((w) => w.id === sel) || wps[0];
  const used = wps.reduce((a, w) => a + w.workers, 0);
  const remove = async (w) => {
    if (!window.confirm(`Delete ${w.name}? Its settings will be removed.`)) return;
    try { await api.del(`/business/workplaces/${w.id}`); toast.success("Workplace deleted"); setSel(null); reload(); } catch (e) { toast.error(e.message); }
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600" data-testid="plan-usage">{wps.length} of {data.limits.workplaces} workplaces · {used} of {data.limits.workers} workers covered</p>
        <div className="flex gap-2">
          {active && wps.length > 0 && <Button variant="outline" size="sm" className="rounded-xl" data-testid="company-report-download" onClick={() => downloadFile("/business/company/report.csv", "company-report.csv").catch((e) => toast.error(e.message))}><Download className="mr-1.5 h-4 w-4" />Company report</Button>}
          <Button size="sm" data-testid="add-workplace" disabled={wps.length >= data.limits.workplaces} onClick={() => setEdit("new")} className="rounded-xl bg-emerald-800 hover:bg-emerald-900"><Plus className="mr-1 h-4 w-4" />Add workplace</Button>
        </div>
      </div>
      {wps.length === 0 ? (
        <div className="vh-card p-8 text-center" data-testid="no-workplaces"><Factory className="mx-auto h-8 w-8 text-emerald-700" /><p className="mt-2 font-semibold text-emerald-950">Register your first workplace</p><p className="text-sm text-slate-500">Add the site location, worker count and shifts to start monitoring.</p></div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {wps.map((w) => (
            <div key={w.id} data-testid="workplace-card" onClick={() => setSel(w.id)} role="button" tabIndex={0}
              className={`vh-card cursor-pointer p-4 ${current?.id === w.id ? "ring-2 ring-emerald-600/40" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate font-semibold text-emerald-950">{w.name}</p><p className="flex items-center gap-1 text-xs text-slate-500"><Users className="h-3.5 w-3.5" />{w.workers} workers · {w.shifts.length} shift{w.shifts.length > 1 ? "s" : ""}</p></div>
                {w.summary?.aqi != null ? <AqiPill aqi={w.summary.aqi} category={w.summary.category} testId="workplace-card-aqi" /> : <Wind className="h-4 w-4 text-slate-300" />}
              </div>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={(e) => { e.stopPropagation(); setEdit(w); }} className="flex items-center gap-1 text-xs text-slate-500 hover:text-emerald-800" data-testid="workplace-edit"><Pencil className="h-3.5 w-3.5" />Edit</button>
                <button type="button" onClick={(e) => { e.stopPropagation(); remove(w); }} className="flex items-center gap-1 text-xs text-slate-500 hover:text-red-700" data-testid="workplace-delete"><Trash2 className="h-3.5 w-3.5" />Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {current && (active ? <WorkplaceInsights key={current.id} wid={current.id} /> : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="corporate-locked">Monitoring, alerts and reports open once your plan is active. See “Plan & billing”.</div>
      ))}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{edit === "new" ? "Add workplace" : "Edit workplace"}</DialogTitle><DialogDescription>Site details used for monitoring, alerts and shift reports.</DialogDescription></DialogHeader>
          {edit && <WorkplaceForm initial={edit === "new" ? null : edit} onDone={() => { setEdit(null); reload(); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export const CorporateDashboard = ({ me, reload }) => {
  const active = ["active", "expiring"].includes(me.subscription.status);
  const [tab, setTab] = useState(active ? "workplaces" : "billing");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="mb-6 print:hidden">
        <TabsTrigger value="workplaces" data-testid="tab-workplaces"><Building2 className="mr-1.5 h-4 w-4" />Workplaces</TabsTrigger>
        <TabsTrigger value="billing" data-testid="tab-billing"><ShieldCheck className="mr-1.5 h-4 w-4" />Plan & billing</TabsTrigger>
      </TabsList>
      <TabsContent value="workplaces"><Workplaces active={active} /></TabsContent>
      <TabsContent value="billing"><BillingPanel me={me} onPaid={() => { reload(); setTab("workplaces"); }} /></TabsContent>
    </Tabs>
  );
};
