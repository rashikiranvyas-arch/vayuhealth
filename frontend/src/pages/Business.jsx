import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Factory, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/vayu/CitySelect";
import { api } from "@/lib/api";
import { ErrorBox, fmtDate, fmtINR, Spinner, useLoad } from "@/components/business/common";
import { pollOrder, SubscriptionBadge } from "@/components/business/Billing";
import { HealthcareDashboard } from "@/components/business/HealthcareDashboard";
import { CorporateDashboard } from "@/components/business/CorporateDashboard";

const KINDS = {
  healthcare: { icon: Stethoscope, title: "Healthcare provider", text: "Doctors, dispensaries, clinics and hospitals: get a verified listing for nearby users and service-area pollution insights.",
    types: [["doctor", "Individual doctor"], ["dispensary", "Dispensary"], ["clinic", "Clinic"], ["respiratory_clinic", "Respiratory / chest clinic"], ["hospital", "Hospital"]] },
  corporate: { icon: Factory, title: "Company / industrial workplace", text: "Factories and workplaces: monitor sites, forecast risk by shift, alert supervisors and download reports.", types: [["company", "Company"]] },
};

const PlanOverview = () => {
  const { data } = useLoad("/billing/plans");
  if (!data) return null;
  return (
    <div className="grid gap-4 md:grid-cols-3" data-testid="plan-overview">
      {data.plans.map((p) => (
        <div key={p.id} className="vh-card p-5" data-testid={`plan-card-${p.id}`}>
          <p className="vh-eyebrow">{p.audience === "corporate" ? "Corporate" : "Healthcare"}</p>
          <h3 className="mt-1 font-display text-lg font-bold text-emerald-950">{p.name}</h3>
          <p className="mt-2 font-display text-2xl font-extrabold text-emerald-950">{fmtINR(p.prices.monthly_launch)}<span className="text-sm font-medium text-slate-500">/month</span></p>
          <p className="text-xs text-slate-500">Launch price for the first {data.launch_periods} months, then {fmtINR(p.prices.monthly_standard)}/month · or {fmtINR(p.prices.annual)}/year (2 months free)</p>
          <ul className="mt-3 space-y-1 text-sm text-slate-600">{p.features.slice(0, 4).map((f) => <li key={f}>• {f}</li>)}</ul>
        </div>
      ))}
    </div>
  );
};

const Onboarding = ({ onCreated }) => {
  const [kind, setKind] = useState(null);
  const [form, setForm] = useState({ org_type: "", name: "", contact_phone: "", city: "", industry: "" });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (!form.org_type) { toast.error("Select your practice type"); setBusy(false); return; }
      await api.post("/business/org", { kind, ...form });
      toast.success("Business profile created");
      onCreated();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-8" data-testid="business-onboarding">
      <div className="grid gap-4 md:grid-cols-2">
        {Object.entries(KINDS).map(([k, v]) => (
          <button key={k} type="button" data-testid={`onboard-${k}`} onClick={() => { setKind(k); setForm((p) => ({ ...p, org_type: k === "corporate" ? "company" : "" })); }}
            className={`vh-card p-6 text-left ${kind === k ? "ring-2 ring-emerald-600/40" : ""}`}>
            <v.icon className="h-8 w-8 text-emerald-700" />
            <p className="mt-3 font-display text-lg font-bold text-emerald-950">{v.title}</p>
            <p className="mt-1 text-sm text-slate-600">{v.text}</p>
          </button>
        ))}
      </div>
      {kind && (
        <form onSubmit={submit} className="vh-card grid gap-4 p-6 md:grid-cols-2" data-testid="org-form">
          {kind === "healthcare" && (
            <div className="space-y-1.5"><Label>You are a</Label>
              <select data-testid="org-type" required value={form.org_type} onChange={set("org_type")} className="h-10 w-full rounded-xl border border-input bg-white px-3 text-sm">
                <option value="" disabled>Select your practice type…</option>
                {KINDS.healthcare.types.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              {form.org_type && <p className="text-xs text-slate-500" data-testid="org-plan-hint">{["doctor", "dispensary"].includes(form.org_type) ? "Individual Doctor / Dispensary plan" : "Clinic / Hospital plan"} — the plan is set by this choice and checked when your facility is verified.</p>}
            </div>
          )}
          <div className="space-y-1.5"><Label>{kind === "corporate" ? "Company name" : "Practice / organisation name"}</Label><Input required data-testid="org-name" value={form.name} onChange={set("name")} className="h-10 rounded-xl" /></div>
          <div className="space-y-1.5"><Label>Contact phone</Label><Input data-testid="org-phone" value={form.contact_phone} onChange={set("contact_phone")} className="h-10 rounded-xl" placeholder="10-digit mobile (needed for Cashfree)" /></div>
          {kind === "corporate"
            ? <div className="space-y-1.5"><Label>Industry (optional)</Label><Input data-testid="org-industry" value={form.industry} onChange={set("industry")} className="h-10 rounded-xl" placeholder="e.g. Manufacturing" /></div>
            : <div className="space-y-1.5"><Label>City (optional)</Label><Input data-testid="org-city" value={form.city} onChange={set("city")} className="h-10 rounded-xl" /></div>}
          <div className="md:col-span-2"><Button type="submit" disabled={busy} data-testid="org-create" className="rounded-xl bg-emerald-800 hover:bg-emerald-900">{busy ? "Creating…" : "Create business profile"}</Button></div>
        </form>
      )}
      <div><p className="vh-eyebrow mb-3">Plans</p><PlanOverview /></div>
    </div>
  );
};

export default function Business() {
  const { data: me, loading, error, reload } = useLoad("/business/me");
  const [params, setParams] = useSearchParams();
  const orderId = params.get("order");
  useEffect(() => {
    if (!orderId) return;
    toast.message("Checking your payment…");
    pollOrder(orderId).then((o) => {
      if (o.status === "paid") toast.success("Payment received. Your plan is active.");
      else if (o.status === "failed") toast.error("Payment failed or expired. No subscription was added.");
      else toast.message("Payment is still processing. Refresh in a minute.");
      reload();
    }).catch((e) => toast.error(e.message)).finally(() => setParams({}, { replace: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  if (loading && !me) return <Spinner testId="business-loading" />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const org = me.org;
  return (
    <div data-testid="business-page">
      <PageHeader eyebrow="VayuHealth for Business" showCity={false}
        title={org ? org.name : "Air-quality intelligence for your organisation"}
        subtitle={org ? (org.kind === "healthcare" ? "Healthcare business network dashboard" : "Corporate industrial air-quality intelligence") : "Choose the account that fits you. Data is environmental and aggregated — no patient or employee health data."}>
        {org && <SubscriptionBadge sub={me.subscription} />}
      </PageHeader>
      {org && me.subscription.status === "expiring" && <div data-testid="expiring-banner" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Your plan ends on {fmtDate(me.subscription.ends_at)}. Renew in “Plan & billing” to avoid interruption.</div>}
      {org && me.subscription.status === "expired" && <div data-testid="expired-banner" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Your plan ended on {fmtDate(me.subscription.ends_at)}. Dashboards{org.kind === "healthcare" ? " and your public listing" : ""} are paused until you renew.</div>}
      {!org && <Onboarding onCreated={reload} />}
      {org?.kind === "healthcare" && <HealthcareDashboard me={me} reload={reload} />}
      {org?.kind === "corporate" && <CorporateDashboard me={me} reload={reload} />}
    </div>
  );
}
