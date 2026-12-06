import { Link } from "react-router-dom";
import { Wind, FlaskConical } from "lucide-react";
import { getBand } from "@/data/aqi";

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

export const DemoBadge = ({ className = "" }) => (
  <span data-testid="demo-data-badge" className={`inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-800 ${className}`}>
    <FlaskConical className="h-3 w-3" /> Demo data
  </span>
);

export const DemoNotice = ({ className = "" }) => (
  <div data-testid="demo-data-notice" className={`flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/90 px-4 py-2.5 text-xs text-emerald-900 ${className}`}>
    <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
    <p>
      <b>Realistic demonstration data.</b> Values are simulated for product demonstration and are not a live sensor feed or an official reading.
    </p>
  </div>
);

export const AqiBadge = ({ aqi, className = "", testId }) => {
  const b = getBand(aqi);
  return (
    <span data-testid={testId} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`} style={{ background: b.bg, borderColor: b.border, color: b.text }}>
      <span className="h-2 w-2 rounded-full" style={{ background: b.color }} />
      {b.label}
    </span>
  );
};
