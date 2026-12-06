import { LIMITS } from "@/data/aqi";
import { Progress } from "@/components/ui/progress";

export const PollutantCard = ({ id, value, big = false }) => {
  const l = LIMITS[id];
  const ratio = value / l.naaqs;
  const color = ratio <= 0.5 ? "#10b981" : ratio <= 1 ? "#84cc16" : ratio <= 1.5 ? "#f59e0b" : ratio <= 2.5 ? "#ea580c" : "#dc2626";
  const whoX = (value / l.who).toFixed(1);
  return (
    <div data-testid={`pollutant-card-${id}`} className="vh-card p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="vh-eyebrow">{l.name}</p>
          <p className={`mt-2 font-display font-extrabold tracking-tight text-emerald-950 ${big ? "text-4xl" : "text-3xl"}`}>
            {value}<span className="ml-1 text-xs font-medium text-slate-500">{l.unit}</span>
          </p>
        </div>
        <span className="rounded-full px-2 py-1 text-[11px] font-semibold" style={{ background: `${color}1f`, color }}>{ratio <= 1 ? "Within limit" : `${ratio.toFixed(1)}× limit`}</span>
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-emerald-50">
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, ratio * 50)}%`, background: color }} />
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-slate-500">
        <span>India NAAQS: {l.naaqs}</span>
        <span>WHO: {l.who} · {whoX}×</span>
      </div>
      {big && <p className="mt-3 text-xs text-slate-500">{l.desc}</p>}
    </div>
  );
};

export const WeatherStat = ({ icon: Icon, label, value, testId }) => (
  <div data-testid={testId} className="flex items-center gap-3 rounded-xl bg-emerald-50/70 p-3">
    <span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-emerald-700 shadow-sm"><Icon className="h-4 w-4" /></span>
    <div>
      <p className="text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className="text-sm font-semibold text-emerald-950">{value}</p>
    </div>
  </div>
);

export { Progress };
