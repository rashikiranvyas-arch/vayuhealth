import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const Tip = ({ active, payload, label, unit }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-emerald-100 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-emerald-950">{payload[0].payload.dayLabel ? `${payload[0].payload.dayLabel} ${label}` : label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-1.5 text-slate-600">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          {p.name}: <b className="text-emerald-950">{p.value}{unit ? ` ${unit}` : ""}</b>
        </p>
      ))}
    </div>
  );
};

export const TrendChart = ({ data, series, height = 260, unit, refLine, xKey = "label", interval = "preserveEnd", testId }) => (
  <div data-testid={testId} style={{ height }} className="w-full">
    <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 320, height: 200 }}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#e6ede9" vertical={false} />
        <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: "#6a8277" }} tickLine={false} axisLine={false} interval={interval} minTickGap={24} />
        <YAxis tick={{ fontSize: 11, fill: "#6a8277" }} tickLine={false} axisLine={false} />
        <Tooltip content={<Tip unit={unit} />} />
        {refLine && <ReferenceLine y={refLine.value} stroke={refLine.color || "#ea580c"} strokeDasharray="5 4" label={{ value: refLine.label, fontSize: 10, fill: refLine.color || "#ea580c", position: "insideTopRight" }} />}
        {series.map((s) => (
          <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.2} fill={`url(#g-${s.key})`} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  </div>
);
