import { useState } from "react";
import { BadgeCheck, Loader2, ShieldAlert, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/vayu/CitySelect";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { ErrorBox, fmtDate, Spinner, useLoad } from "@/components/business/common";
import { SubscriptionBadge } from "@/components/business/Billing";

const Facilities = () => {
  const [status, setStatus] = useState("pending");
  const { data, loading, error, reload } = useLoad(`/admin/facilities?status=${status}`);
  const [notes, setNotes] = useState({});
  const [busy, setBusy] = useState(null);
  const review = async (id, action) => {
    setBusy(id);
    try { await api.post(`/admin/facilities/${id}/review`, { action, note: notes[id] || "" }); toast.success(action === "approve" ? "Facility verified" : "Facility rejected"); reload(); }
    catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  return (
    <div className="space-y-4">
      <div className="flex gap-2">{["pending", "verified", "rejected", "all"].map((s) => <button key={s} data-testid={`admin-fac-filter-${s}`} onClick={() => setStatus(s)} className={`rounded-full border px-3 py-1 text-sm capitalize ${status === s ? "border-emerald-700 bg-emerald-800 text-white" : "border-[#e5eee9] bg-white text-slate-600"}`}>{s}</button>)}</div>
      {loading ? <Spinner /> : error ? <ErrorBox error={error} onRetry={reload} /> : data.facilities.length === 0 ? <p className="vh-card p-6 text-sm text-slate-500" data-testid="admin-fac-empty">No facilities with status “{status}”.</p> : (
        <ul className="space-y-3">
          {data.facilities.map((f) => (
            <li key={f.id} data-testid="admin-facility" className="vh-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-emerald-950">{f.name} <span className="text-xs font-normal capitalize text-slate-500">· {f.facility_type.replace("_", " ")}</span></p>
                  <p className="text-xs text-slate-500">{f.address} · {f.lat.toFixed(4)}, {f.lng.toFixed(4)} · {f.phone}</p>
                  <p className="mt-1 text-sm text-slate-700">Registration: <b>{f.registration_number}</b> — {f.registration_authority}</p>
                  <p className="text-xs text-slate-500">Organisation: {f.org?.name} ({f.org?.org_type?.replace("_", " ")} · {f.org?.plan} plan) · owner {f.owner?.full_name} ({f.owner?.email}) · submitted {fmtDate(f.verification.submitted_at)}</p>
                  {f.specialties?.length > 0 && <p className="text-xs text-slate-500">Specialties: {f.specialties.join(", ")}</p>}
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-slate-700" data-testid="admin-fac-status">{f.verification.status}</span>
              </div>
              <p className="mt-2 text-xs text-amber-800">Check the registration number with the stated authority (e.g. NMC / State Medical Council register or Clinical Establishments registry) before approving.</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Input value={notes[f.id] || ""} onChange={(e) => setNotes((p) => ({ ...p, [f.id]: e.target.value }))} placeholder="Note to the facility (optional)" className="h-9 max-w-sm rounded-lg" data-testid="admin-fac-note" />
                <Button size="sm" disabled={busy === f.id} onClick={() => review(f.id, "approve")} data-testid="admin-fac-approve" className="rounded-lg bg-emerald-800 hover:bg-emerald-900"><BadgeCheck className="mr-1 h-4 w-4" />Approve</Button>
                <Button size="sm" variant="outline" disabled={busy === f.id} onClick={() => review(f.id, "reject")} data-testid="admin-fac-reject" className="rounded-lg"><XCircle className="mr-1 h-4 w-4" />Reject</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const Organisations = () => {
  const { data, loading, error, reload } = useLoad("/admin/organizations");
  const [busy, setBusy] = useState(null);
  const act = async (o, path, body) => {
    setBusy(o.id);
    try { await api.post(`/admin/organizations/${o.id}/${path}`, body); toast.success(path === "grant" ? "Plan period added" : "Plan cancelled"); reload(); }
    catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <div className="vh-card overflow-x-auto p-2">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-3">Organisation</th><th>Type</th><th>Owner</th><th>Subscription</th><th className="text-right">Manage</th></tr></thead>
        <tbody className="divide-y divide-[#eef3f0]">
          {data.organizations.map((o) => (
            <tr key={o.id} data-testid="admin-org-row">
              <td className="p-3 font-semibold text-emerald-950">{o.name}</td>
              <td className="capitalize">{o.org_type.replace("_", " ")}</td>
              <td className="text-xs">{o.owner?.full_name}<span className="block text-slate-500">{o.owner?.email}</span></td>
              <td><SubscriptionBadge sub={o.subscription} /></td>
              <td className="space-x-1 p-3 text-right">
                {busy === o.id && <Loader2 className="inline h-4 w-4 animate-spin" />}
                <Button size="sm" variant="outline" className="rounded-lg" data-testid="admin-grant-month" onClick={() => act(o, "grant", { billing: "monthly", periods: 1, note: "Activated by admin" })}>+1 month</Button>
                <Button size="sm" variant="outline" className="rounded-lg" data-testid="admin-grant-year" onClick={() => act(o, "grant", { billing: "annual", periods: 1, note: "Activated by admin" })}>+1 year</Button>
                <Button size="sm" variant="outline" className="rounded-lg text-red-700" data-testid="admin-revoke" disabled={!["active", "expiring"].includes(o.subscription.status)} onClick={() => window.confirm(`Cancel the current and future plan periods for ${o.name}?`) && act(o, "revoke")}>Cancel</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="p-3 text-xs text-slate-500">“+1 month / +1 year” records an offline or complimentary period (no online payment). Online payments add periods automatically.</p>
    </div>
  );
};

export default function Admin() {
  const { user } = useAuth();
  if (!user?.is_admin) return <div className="vh-card flex items-center gap-2 p-6 text-sm text-slate-600" data-testid="admin-denied"><ShieldAlert className="h-5 w-5 text-red-600" />Admin access only.</div>;
  return (
    <div data-testid="admin-page">
      <PageHeader eyebrow="Admin" title="Business network admin" subtitle="Verify healthcare facilities and manage subscriptions." showCity={false} />
      <Tabs defaultValue="facilities">
        <TabsList className="mb-6"><TabsTrigger value="facilities" data-testid="admin-tab-facilities">Facility verification</TabsTrigger><TabsTrigger value="orgs" data-testid="admin-tab-orgs">Organisations & plans</TabsTrigger></TabsList>
        <TabsContent value="facilities"><Facilities /></TabsContent>
        <TabsContent value="orgs"><Organisations /></TabsContent>
      </Tabs>
    </div>
  );
}
