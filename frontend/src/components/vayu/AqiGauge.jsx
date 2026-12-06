import { getBand } from "@/data/aqi";

const polar = (cx, cy, r, deg) => [cx + r * Math.cos((deg * Math.PI) / 180), cy - r * Math.sin((deg * Math.PI) / 180)];
const arc = (cx, cy, r, fromFrac, toFrac) => {
  const [x1, y1] = polar(cx, cy, r, 180 - fromFrac * 180);
  const [x2, y2] = polar(cx, cy, r, 180 - toFrac * 180);
  return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
};

export const AqiGauge = ({ aqi, size = "lg" }) => {
  const b = getBand(aqi);
  const frac = Math.min(1, aqi / 500);
  const [nx, ny] = polar(120, 120, 74, 180 - frac * 180);
  return (
    <div data-testid="aqi-gauge" className={`relative mx-auto ${size === "lg" ? "max-w-[320px]" : "max-w-[220px]"}`}>
      <svg viewBox="0 0 240 140" className="w-full" role="img" aria-label={`AQI ${aqi}, ${b.label}`}>
        <path d={arc(120, 120, 92, 0, 1)} stroke="#e8f1ec" strokeWidth="16" fill="none" strokeLinecap="round" />
        <path d={arc(120, 120, 92, 0, Math.max(0.01, frac))} stroke={b.color} strokeWidth="16" fill="none" strokeLinecap="round" style={{ transition: "all 0.8s cubic-bezier(0.22,1,0.36,1)" }} />
        <circle cx={nx} cy={ny} r="5" fill="#fff" stroke={b.color} strokeWidth="3" />
        <text x="120" y="100" textAnchor="middle" className="font-display" style={{ fontSize: 52, fontWeight: 800, fill: "#0e2019" }}>{aqi}</text>
        <text x="120" y="122" textAnchor="middle" style={{ fontSize: 12, fontWeight: 600, fill: b.text, letterSpacing: "0.12em" }}>AQI · NAQI INDIA</text>
      </svg>
    </div>
  );
};
