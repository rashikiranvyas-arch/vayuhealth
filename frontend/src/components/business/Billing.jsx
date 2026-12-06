import { useState } from "react";
import { BadgeCheck, CalendarClock, CreditCard, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { fmtDate, fmtINR, Section, useLoad } from "@/components/business/common";

const loadScript = (src, globalName) => new Promise((resolve, reject) => {
  if (window[globalName]) return resolve(window[globalName]);
  const s = document.createElement("script");
  s.src = src; s.async = true;
  s.onload = () => (window[globalName] ? resolve(window[globalName]) : reject(new Error("Payment page could not load")));
  s.onerror = () => reject(new Error("Payment page could not load. Check your connection."));
  document.body.appendChild(s);
});

export const pollOrder = async (orderId, tries = 10) => {
  for (let i = 0; i < tries; i += 1) {
    const o = await api.get(`/billing/orders/${orderId}`);
    if (o.status === "paid" || o.status === "failed") return o;
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { status: "pending" };
};

const STATUS_STYLE = {
  active: "border-emerald-200 bg-emerald-50 text-emerald-800",
  expiring: "border-amber-200 bg-amber-50 text-amber-800",
  expired: "border-red-200 bg-red-50 text-red-800",
  none: "border-slate-200 bg-slate-50 text-slate-700",
};
const STATUS_TEXT = { active: "Active", expiring: "Expiring soon", expired: "Expired", none: "No plan yet" };

export const SubscriptionBadge = ({ sub }) => (
  <span data-testid="subscription-status" data-status={sub.status} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_STYLE[sub.status]}`}>
    <ShieldCheck className="h-3.5 w-3.5" />{STATUS_TEXT[sub.status]}{sub.ends_at && sub.status !== "none" ? ` · ${sub.status === "expired" ? "ended" : "until"} ${fmtDate(sub.ends_at)}` : ""}
  </span>
);

export const PlanCheckout = ({ me, onPaid, compact = false }) => {
  const { data, loading } = useLoad("/billing/plans");
  const [billing, setBilling] = useState("monthly");
  const [provider, setProvider] = useState(null);
  const [busy, setBusy] = useState(false);
  if (loading || !data) return <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Loading plans…</div>;
  const planId = { doctor: "doctor", dispensary: "doctor", clinic: "clinic", respiratory_clinic: "clinic", hospital: "clinic", company: "corporate" }[me.org.org_type];
  const plan = data.plans.find((p) => p.id === planId);
  const providers = Object.entries(data.providers).filter(([, on]) => on).map(([k]) => k);
  const chosen = provider || providers[0];
  const price = billing === "annual" ? plan.prices.annual : plan.prices.monthly_next;
  const isLaunch = billing === "monthly" && plan.prices.monthly_next_type === "launch";
  const renewing = ["active", "expiring", "expired"].includes(me.subscription.status);

  const pay = async () => {
    setBusy(true);
    try {
      const r = await api.post("/billing/checkout", { billing, provider: chosen, origin_url: window.location.origin });
      if (r.provider === "razorpay") {
        const Razorpay = await loadScript("https://checkout.razorpay.com/v1/checkout.js", "Razorpay");
        const rzp = new Razorpay({
          key: r.key_id, order_id: r.razorpay_order_id, amount: r.amount, currency: r.currency, name: r.name, description: r.description,
          prefill: r.prefill, theme: { color: "#065f46" },
          handler: async (resp) => {
            try {
              const v = await api.post("/billing/razorpay/verify", resp);
              const final = v.status === "paid" ? v : await pollOrder(r.order_id);
              if (final.status === "paid") { toast.success("Payment received. Your plan is active."); onPaid?.(); }
              else toast.message("Payment is still processing. Your plan will activate once it is confirmed.");
            } catch (e) { toast.error(e.message); }
          },
          modal: { ondismiss: () => setBusy(false) },
        });
        rzp.on("payment.failed", () => toast.error("Payment failed. No subscription was added."));
        rzp.open();
      } else {
        const Cashfree = await loadScript("https://sdk.cashfree.com/js/v3/cashfree.js", "Cashfree");
        await Cashfree({ mode: r.mode }).checkout({ paymentSessionId: r.payment_session_id, redirectTarget: "_self" });
      }
    } catch (e) {
      toast.error(e.message);
      setBusy(false);
    }
  };

  return (
    <div data-testid="plan-checkout" className={compact ? "" : "vh-card p-6"}>
      {!compact && <p className="vh-eyebrow mb-1">{renewing ? "Renew or extend" : "Choose billing"}</p>}
      <h3 className="font-display text-xl font-bold text-emerald-950" data-testid="plan-name">{plan.name} plan</h3>
      <ul className="mt-3 grid gap-1.5 text-sm text-slate-600 sm:grid-cols-2">
        {plan.features.map((f) => <li key={f} className="flex gap-2"><BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{f}</li>)}
      </ul>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {["monthly", "annual"].map((b) => (
          <button key={b} type="button" data-testid={`billing-${b}`} onClick={() => setBilling(b)}
            className={`rounded-2xl border p-4 text-left transition-colors ${billing === b ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/20" : "border-[#e5eee9] hover:bg-emerald-50/50"}`}>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{b === "monthly" ? "Monthly · 30 days" : "Annual · 365 days"}</p>
            {b === "monthly" ? (
              <p className="mt-1 font-display text-2xl font-extrabold text-emerald-950">{fmtINR(plan.prices.monthly_next)}
                {plan.prices.monthly_next_type === "launch" && <span className="ml-2 text-sm font-medium text-slate-400 line-through">{fmtINR(plan.prices.monthly_standard)}</span>}
              </p>
            ) : (
              <p className="mt-1 font-display text-2xl font-extrabold text-emerald-950">{fmtINR(plan.prices.annual)}</p>
            )}
            <p className="mt-1 text-xs text-slate-500">
              {b === "monthly"
                ? (plan.prices.monthly_next_type === "launch" ? `Launch price for your first ${data.launch_periods} months (${data.launch_used} of ${data.launch_periods} used), then ${fmtINR(plan.prices.monthly_standard)}/month` : `${fmtINR(plan.prices.monthly_standard)} per month`)
                : `2 months free · about ${fmtINR(plan.prices.annual_monthly_equivalent)}/month`}
            </p>
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">{data.note} Prices in INR.</p>
      {providers.length > 1 && (
        <div className="mt-4 flex gap-2" data-testid="provider-choice">
          {providers.map((p) => (
            <button key={p} type="button" data-testid={`provider-${p}`} onClick={() => setProvider(p)} className={`rounded-xl border px-3 py-1.5 text-sm font-medium ${chosen === p ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-[#e5eee9] text-slate-600"}`}>
              Pay with {p === "razorpay" ? "Razorpay" : "Cashfree"}
            </button>
          ))}
        </div>
      )}
      {providers.length === 0 ? (
        <div data-testid="payments-not-configured" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Online payment (Razorpay / Cashfree) is not switched on yet. Your plan can be activated by the VayuHealth admin after an offline payment. Please contact VayuHealth support.
        </div>
      ) : (
        <Button data-testid="checkout-button" onClick={pay} disabled={busy} className="mt-4 h-11 rounded-xl bg-emerald-800 px-6 hover:bg-emerald-900">
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CreditCard className="mr-2 h-4 w-4" />}
          {renewing ? "Renew" : "Subscribe"} · {fmtINR(price)}{isLaunch ? " (launch price)" : ""}
        </Button>
      )}
    </div>
  );
};

export const BillingPanel = ({ me, onPaid }) => {
  const { data } = useLoad("/billing/history", [me.subscription.ends_at]);
  const s = me.subscription;
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-2">
        <Section title="Your subscription" eyebrow="Billing" testId="subscription-panel">
          <SubscriptionBadge sub={s} />
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-slate-500">Plan</dt><dd className="font-semibold text-emerald-950">{s.plan_name}</dd></div>
            <div><dt className="text-xs text-slate-500">Billing</dt><dd className="font-semibold capitalize text-emerald-950">{s.billing || "—"}</dd></div>
            <div><dt className="text-xs text-slate-500">Paid until</dt><dd className="font-semibold text-emerald-950" data-testid="subscription-ends">{fmtDate(s.ends_at)}</dd></div>
            <div><dt className="text-xs text-slate-500">Days left</dt><dd className="font-semibold text-emerald-950">{s.days_left != null ? Math.floor(s.days_left) : "—"}</dd></div>
          </dl>
          <p className="mt-4 flex gap-2 text-xs text-slate-500"><CalendarClock className="h-4 w-4 shrink-0" />Prepaid plan, no auto-debit. You get a reminder in the alert bell 7 days before it ends. Renewing adds a new period after the current one.</p>
        </Section>
        <Section title="Billing history" testId="billing-history">
          {!data?.subscriptions?.length ? <p className="text-sm text-slate-500">No periods yet.</p> : (
            <ul className="divide-y divide-[#eef3f0] text-sm">
              {data.subscriptions.map((p) => (
                <li key={p.id} className="flex items-center justify-between py-2">
                  <span>{fmtDate(p.period_start)} → {fmtDate(p.period_end)}<span className="block text-xs capitalize text-slate-500">{p.billing} · {p.source === "admin" ? "activated by admin" : p.source}{p.price_type === "launch" ? " · launch price" : ""}{p.status === "cancelled" ? " · cancelled" : ""}</span></span>
                  <b className="text-emerald-950">{p.source === "admin" ? "—" : fmtINR(p.amount_paise)}</b>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <div className="lg:col-span-3"><PlanCheckout me={me} onPaid={onPaid} /></div>
    </div>
  );
};
