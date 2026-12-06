import { Link } from "react-router-dom";
import { Wind, FlaskConical } from "lucide-react";
import { getBand } from "@/data/aqi";
import { useVayu } from "@/context/AppContext";

export const Logo = ({ to = "/", light = false, className = "" }) => (
  <Link to={to} data-testid="brand-logo" className={`flex items-center gap-2.5 ${className}`}>
    <span className={`grid h-9 w-9 place-items-center rounded-xl ${light ? "bg-emerald-400 text-emerald-950" : "bg-emerald-800 text-white"}`}>
      <Wind className="h-5 w-5" strokeWidth={2.2} />
    </span>
    <span className={`font-display text-lg font-extrabold tracking-tight ${light ? "text-white" : "text-emerald-950"}`}>
      Vayu<span className={light ? "text-emerald-300" : "text-emerald-600"}>Health</span>
    </span>
  </Link>
);

const BADGE_STYLES = {
  live: "border-emerald-200 bg-emerald-50 text-emerald-800",
  partial: "border-amber-200 bg-amber-50 text-amber-800",
  demo: "border-amber-200 bg-amber-50 text-amber-800",
  loading: "border-slate-200 bg-slate-50 text-slate-600",
};

export const DemoBadge = ({ className = "" }) => {
  const { dataStatus } = useVayu();
  const { mode, badge } = dataStatus;
  return (
    <span data-testid="demo-data-badge" data-mode={mode} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider ${BADGE_STYLES[mode]} ${className}`}>
      {mode === "live" ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> : <FlaskConical className="h-3 w-3" />} {badge}
    </span>
  );
};

export const DemoNotice = ({ className = "", scope }) => {
  const { dataStatus, overviewLive } = useVayu();
  const live = dataStatus.mode === "live";
  const cityText = scope === "cities" ? (overviewLive ? " City comparison values are live Open-Meteo model estimates." : " City comparison values are demonstration data.") : "";
  return (
    <div data-testid="demo-data-notice" data-mode={dataStatus.mode} className={`flex items-start gap-2.5 rounded-xl border px-4 py-2.5 text-xs ${live ? "border-emerald-200/80 bg-emerald-50/90 text-emerald-900" : "border-amber-200/80 bg-amber-50/80 text-amber-900"} ${className}`}>
      <FlaskConical className={`mt-0.5 h-4 w-4 shrink-0 ${live ? "text-emerald-700" : "text-amber-700"}`} />
      <p>{dataStatus.notice}{cityText}</p>
    </div>
  );
};

export const AqiBadge = ({ aqi, className = "", testId }) => {
  const b = getBand(aqi);
  return (
    <span data-testid={testId} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`} style={{ background: b.bg, borderColor: b.border, color: b.text }}>
      <span className="h-2 w-2 rounded-full" style={{ background: b.color }} />
      {b.label}
    </span>
  );
};
