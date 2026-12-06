import { Link } from "react-router-dom";
import { ArrowRight, Bell, BellOff, Trash2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useNotifications } from "@/context/NotificationContext";

const LEVEL = { high: "border-red-200 bg-red-50/70", warn: "border-amber-200 bg-amber-50/70" };

export const NotificationBell = () => {
  const { items, unread, markAllRead, clear } = useNotifications();
  return (
    <Popover onOpenChange={(o) => !o && markAllRead()}>
      <PopoverTrigger asChild>
        <button data-testid="notification-bell" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} className="relative grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#e3ece7] text-emerald-900 transition-colors hover:bg-emerald-50">
          <Bell className="h-[18px] w-[18px]" />
          {unread > 0 && <span data-testid="notification-unread-count" className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{unread}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[340px] max-w-[92vw] p-0" data-testid="notification-panel">
        <div className="flex items-center justify-between border-b border-[#e5eee9] px-4 py-3">
          <p className="font-display text-sm font-bold text-emerald-950">Air quality alerts</p>
          {items.length > 0 && (
            <button onClick={clear} data-testid="notification-clear" className="flex items-center gap-1 text-xs text-slate-500 hover:text-red-700"><Trash2 className="h-3.5 w-3.5" />Clear</button>
          )}
        </div>
        <div className="vh-scroll max-h-80 space-y-2 overflow-y-auto p-3">
          {items.length === 0 && (
            <div className="py-6 text-center text-sm text-slate-500" data-testid="notification-empty"><BellOff className="mx-auto mb-2 h-6 w-6 text-slate-300" />No alerts yet. You will be notified when air quality crosses your limits or you change location.</div>
          )}
          {items.map((n) => (
            <div key={n.id} data-testid="notification-item" className={`rounded-xl border p-3 ${LEVEL[n.level] || ""}`}>
              {n.source !== "live" && <span data-testid="notification-sample-badge" className="mb-1 inline-block rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-700">Sample alert · demo data</span>}
              <p className="text-sm font-semibold text-emerald-950">{n.title}</p>
              <p className="mt-0.5 text-xs text-slate-600">{n.body}</p>
              {n.link && <Link to={n.link} data-testid="notification-link" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline">Open <ArrowRight className="h-3 w-3" /></Link>}
              <p className="mt-1.5 text-[10px] uppercase tracking-wider text-slate-400">{new Date(n.ts).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {n.source === "live" ? "live data" : n.source === "partial" ? "partly live" : "demo data"}</p>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};
