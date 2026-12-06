export const AQI_BANDS = [
  { key: "good", min: 0, max: 50, label: "Good", risk: "Minimal Risk", color: "#10b981", bg: "#ecfdf5", border: "#a7f3d0", text: "#047857" },
  { key: "satisfactory", min: 51, max: 100, label: "Satisfactory", risk: "Low Risk", color: "#84cc16", bg: "#f7fee7", border: "#d9f99d", text: "#4d7c0f" },
  { key: "moderate", min: 101, max: 200, label: "Moderate", risk: "Respiratory Advisory", color: "#f59e0b", bg: "#fffbeb", border: "#fde68a", text: "#b45309" },
  { key: "poor", min: 201, max: 300, label: "Poor", risk: "Elevated Risk", color: "#ea580c", bg: "#fff7ed", border: "#fed7aa", text: "#c2410c" },
  { key: "very-poor", min: 301, max: 400, label: "Very Poor", risk: "Severe Vulnerability", color: "#dc2626", bg: "#fef2f2", border: "#fecaca", text: "#b91c1c" },
  { key: "severe", min: 401, max: 500, label: "Severe", risk: "Emergency Precautions", color: "#7f1d1d", bg: "#fdf2f2", border: "#e8b4b4", text: "#7f1d1d" },
];

export const getBand = (aqi) => AQI_BANDS.find((b) => aqi <= b.max) || AQI_BANDS[AQI_BANDS.length - 1];
export const bandIndex = (aqi) => AQI_BANDS.indexOf(getBand(aqi));

const PM25_BP = [[0, 30, 0, 50], [31, 60, 51, 100], [61, 90, 101, 200], [91, 120, 201, 300], [121, 250, 301, 400], [251, 500, 401, 500]];
const PM10_BP = [[0, 50, 0, 50], [51, 100, 51, 100], [101, 250, 101, 200], [251, 350, 201, 300], [351, 430, 301, 400], [431, 700, 401, 500]];

const subIndex = (v, bps) => {
  for (const [cLo, cHi, iLo, iHi] of bps) {
    if (v <= cHi) return Math.round(iLo + ((v - cLo) / (cHi - cLo)) * (iHi - iLo));
  }
  return 500;
};

export const computeAqi = (pm25, pm10) => Math.min(500, Math.max(subIndex(pm25, PM25_BP), subIndex(pm10, PM10_BP)));

export const LIMITS = {
  pm25: { name: "PM2.5", unit: "µg/m³", naaqs: 60, who: 15, desc: "Fine particles that reach deep into the lungs and bloodstream." },
  pm10: { name: "PM10", unit: "µg/m³", naaqs: 100, who: 45, desc: "Coarse dust and particles that irritate the airways." },
  no2: { name: "NO₂", unit: "µg/m³", naaqs: 80, who: 25, desc: "Traffic and combustion gas linked to asthma flare-ups." },
  so2: { name: "SO₂", unit: "µg/m³", naaqs: 80, who: 40, desc: "Industrial gas that can trigger wheezing and coughing." },
  co: { name: "CO", unit: "mg/m³", naaqs: 2, who: 4, desc: "Colourless gas from incomplete combustion." },
  o3: { name: "O₃", unit: "µg/m³", naaqs: 100, who: 100, desc: "Ground-level ozone that peaks on sunny afternoons." },
};

const hash = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const rand = (seed) => {
  let t = (seed + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const HOUR = 3600000;
const baseHour = () => Math.floor(Date.now() / HOUR);

const diurnal = (hod) => {
  const morning = Math.exp(-Math.pow((hod - 9) / 2.6, 2));
  const evening = Math.exp(-Math.pow((hod - 21) / 3, 2));
  const afternoonDip = Math.exp(-Math.pow((hod - 15) / 3, 2));
  return 1 + 0.22 * morning + 0.3 * evening - 0.22 * afternoonDip;
};

const pointAt = (city, absHour) => {
  const ts = absHour * HOUR;
  const d = new Date(ts);
  const hod = d.getHours();
  const phase = (hash(city.id) % 628) / 100;
  const slow = 0.82 + 0.28 * Math.sin((2 * Math.PI * absHour) / (24 * 5.3) + phase) + 0.1 * Math.sin((2 * Math.PI * absHour) / (24 * 11) + phase * 2);
  const noise = 1 + (rand(hash(city.id) + absHour) - 0.5) * 0.12;
  const f = Math.max(0.35, slow) * diurnal(hod) * noise;
  const pm25 = Math.max(2, Math.round(city.pm25 * f));
  const pm10 = Math.max(4, Math.round(city.pm10 * f * (0.97 + rand(absHour + 7) * 0.06)));
  const rainWave = Math.sin((2 * Math.PI * absHour) / (24 * 4.1) + phase * 1.3);
  const rain = Math.max(0, Math.min(100, Math.round(25 + rainWave * 55 + (rand(absHour + 3) - 0.5) * 10)));
  const wind = Math.max(1, Math.round(city.wind * (0.8 + 0.35 * Math.sin((2 * Math.PI * absHour) / 29 + phase) + (rand(absHour + 11) - 0.5) * 0.2) * (1 + rain / 400)));
  const temp = Math.round((city.temp + city.tempAmp * Math.sin(((hod - 9) / 24) * 2 * Math.PI) - (rain > 70 ? 2 : 0)) * 10) / 10;
  const humidity = Math.max(20, Math.min(98, Math.round(city.humidity - (temp - city.temp) * 2.2 + rain / 8)));
  const gas = (v, k) => Math.max(1, Math.round(v * (0.85 + (f - 0.7) * 0.4) * 10) / 10);
  return {
    ts, hour: hod, day: d.getDate(), pm25, pm10, aqi: computeAqi(pm25, pm10), temp, humidity, wind, rain,
    no2: Math.round(gas(city.no2)), so2: Math.round(gas(city.so2)),
    co: Math.round(gas(city.co) * 10) / 10 || city.co, o3: Math.round(gas(city.o3, 1) * (hod >= 11 && hod <= 17 ? 1.35 : 0.85)),
  };
};

const fmtHour = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric", hour12: true }).replace(" ", "").toLowerCase();
const fmtDay = (ts) => new Date(ts).toLocaleDateString([], { weekday: "short" });
const fmtDate = (ts) => new Date(ts).toLocaleDateString([], { day: "numeric", month: "short" });

export const getCurrent = (city) => ({ ...pointAt(city, baseHour()), uv: Math.max(0, Math.round(8 * Math.sin(((new Date().getHours() - 6) / 12) * Math.PI)) * (1 - 0.0)), pressure: city.pressure, visibility: Math.max(1, Math.round(14 - pointAt(city, baseHour()).pm25 / 25)) });

export const getHistory24 = (city) => {
  const b = baseHour();
  return Array.from({ length: 25 }, (_, i) => {
    const p = pointAt(city, b - 24 + i);
    return { ...p, label: fmtHour(p.ts) };
  });
};

export const getDailySeries = (city, days) => {
  const b = baseHour();
  return Array.from({ length: days }, (_, i) => {
    const hrs = Array.from({ length: 24 }, (_, h) => pointAt(city, b - (days - i) * 24 + h + 1));
    const avg = (k) => Math.round(hrs.reduce((s, x) => s + x[k], 0) / 24);
    const ts = hrs[12].ts;
    return { ts, label: days > 10 ? fmtDate(ts) : fmtDay(ts), pm25: avg("pm25"), pm10: avg("pm10"), aqi: avg("aqi"), no2: avg("no2"), so2: avg("so2"), o3: avg("o3"), co: Math.round(hrs.reduce((s, x) => s + x.co, 0) / 24 * 10) / 10 };
  });
};

export const getForecast72 = (city) => {
  const b = baseHour();
  return Array.from({ length: 72 }, (_, i) => {
    const p = pointAt(city, b + i + 1);
    return { ...p, i, label: fmtHour(p.ts), dayLabel: fmtDay(p.ts), dateLabel: fmtDate(p.ts) };
  });
};

export const summarizeDays = (fc) => {
  const days = [];
  fc.forEach((p) => {
    const key = new Date(p.ts).toDateString();
    let d = days.find((x) => x.key === key);
    if (!d) { d = { key, ts: p.ts, label: p.dayLabel, dateLabel: p.dateLabel, pts: [] }; days.push(d); }
    d.pts.push(p);
  });
  return days.map((d) => {
    const avg = (k) => Math.round(d.pts.reduce((s, x) => s + x[k], 0) / d.pts.length);
    const best = d.pts.reduce((a, b) => (b.aqi < a.aqi ? b : a));
    const worst = d.pts.reduce((a, b) => (b.aqi > a.aqi ? b : a));
    return { ...d, aqi: avg("aqi"), pm25: avg("pm25"), temp: avg("temp"), rain: Math.max(...d.pts.map((x) => x.rain)), wind: avg("wind"), best, worst, hours: d.pts.length };
  });
};

export const bestWindow = (fc, hours = 3, span = 24) => {
  const sub = fc.slice(0, span);
  let best = null;
  for (let i = 0; i + hours <= sub.length; i++) {
    const avg = sub.slice(i, i + hours).reduce((s, x) => s + x.aqi, 0) / hours;
    if (!best || avg < best.avg) best = { avg: Math.round(avg), start: sub[i], end: sub[i + hours - 1] };
  }
  return best;
};

export const weatherLabel = (p) => (p.rain >= 65 ? "Rain likely" : p.rain >= 40 ? "Cloudy, showers possible" : p.humidity > 75 ? "Humid and overcast" : p.temp > 33 ? "Hot and sunny" : "Mostly clear");

export const toTemp = (c, unit) => (unit === "F" ? Math.round((c * 9) / 5 + 32) : Math.round(c));

export const getRisk = (aqi, profile = {}) => {
  const conds = profile.conditions || [];
  const sensitive = conds.some((c) => ["asthma", "copd", "heart", "allergy"].includes(c)) || ["child", "senior"].includes(profile.age_group) || profile.age_group === "pregnant";
  const score = Math.min(100, Math.round(aqi / 4.4 + (sensitive ? 12 : 0) + (profile.activity_level === "high" ? 5 : 0)));
  const levels = [
    { max: 20, label: "Low", color: "#10b981" },
    { max: 40, label: "Mild", color: "#84cc16" },
    { max: 60, label: "Elevated", color: "#f59e0b" },
    { max: 80, label: "High", color: "#ea580c" },
    { max: 100, label: "Severe", color: "#dc2626" },
  ];
  const lvl = levels.find((l) => score <= l.max) || levels[levels.length - 1];
  return { score, sensitive, ...lvl };
};

const roundTo = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
const LIVE_FIELDS = { pm25: 0, pm10: 0, no2: 0, so2: 0, o3: 0, co: 1, temp: 1, humidity: 0, wind: 0, rain: 0, pressure: 0, uv: 0, visibility: 1 };

export const buildLive = (city, hours, now = Date.now()) => {
  const hasAir = hours.some((h) => h.pm25 != null && h.pm10 != null);
  const hasWeather = hours.some((h) => h.temp != null);
  const pts = hours.map((h) => {
    const p = { ...pointAt(city, Math.floor(h.ts / HOUR)), ts: h.ts };
    Object.entries(LIVE_FIELDS).forEach(([k, d]) => { if (h[k] != null) p[k] = roundTo(h[k], d); });
    const dt = new Date(h.ts);
    p.hour = dt.getHours();
    p.day = dt.getDate();
    p.aqi = hasAir ? h.aqi : computeAqi(p.pm25, p.pm10);
    return p;
  }).filter((p) => p.aqi != null);
  if (!pts.length) return null;
  let idx = 0;
  pts.forEach((p, i) => { if (p.ts <= now) idx = i; });
  const withLabels = (p, i) => ({ ...p, i, label: fmtHour(p.ts), dayLabel: fmtDay(p.ts), dateLabel: fmtDate(p.ts) });
  const cur = pts[idx];
  return {
    hasAir,
    hasWeather,
    current: { ...cur, pressure: cur.pressure ?? city.pressure, uv: cur.uv ?? 0, visibility: cur.visibility ?? 10 },
    history24: pts.slice(Math.max(0, idx - 24), idx + 1).map(withLabels),
    forecast: pts.slice(idx + 1, idx + 73).map(withLabels),
  };
};

export const applyStation = (current, station) => ({
  ...current,
  pm25: station.latest?.pm25 != null ? Math.round(station.latest.pm25) : current.pm25,
  pm10: station.latest?.pm10 != null ? Math.round(station.latest.pm10) : current.pm10,
});

export const buildDaily = (rows, count) =>
  rows.slice(-count).map((r) => {
    const pm25 = Math.round(r.pm25);
    const pm10 = Math.round(r.pm10);
    return {
      ts: r.ts, label: count > 10 ? fmtDate(r.ts) : fmtDay(r.ts), pm25, pm10, aqi: computeAqi(pm25, pm10),
      no2: Math.round(r.no2 ?? 0), so2: Math.round(r.so2 ?? 0), o3: Math.round(r.o3 ?? 0), co: roundTo(r.co ?? 0, 1),
    };
  });
