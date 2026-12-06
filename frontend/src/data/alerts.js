import { getBand } from "@/data/aqi";

export const buildAlerts = ({ city, current, forecast, prefs }) => {
  const exceeds = (p) => p.aqi >= prefs.aqi_threshold || p.pm25 >= prefs.pm25_threshold;
  const items = [];
  if (exceeds(current)) {
    items.push({
      key: `${city.id}:now:${getBand(current.aqi).key}`, id: "now", level: "high", when: "Now",
      title: `Threshold exceeded now in ${city.name}`,
      body: `AQI ${current.aqi} (${getBand(current.aqi).label}), PM2.5 ${current.pm25} µg/m³.`,
    });
  }
  const hits = forecast.filter(exceeds);
  if (hits.length) {
    const first = hits[0];
    const peak = hits.reduce((a, b) => (b.aqi > a.aqi ? b : a));
    items.push({
      key: `${city.id}:fc:${new Date(first.ts).toDateString()}:${getBand(peak.aqi).key}`, id: "fc", level: "warn", when: "Forecast",
      title: `${hits.length} forecast hour${hits.length > 1 ? "s" : ""} above your limits in ${city.name}`,
      body: `First expected ${first.dayLabel} ${first.label} (AQI ${first.aqi}), peaking at AQI ${peak.aqi} on ${peak.dayLabel} ${peak.label}. Plan indoor activities around these hours.`,
    });
  }
  return items;
};
