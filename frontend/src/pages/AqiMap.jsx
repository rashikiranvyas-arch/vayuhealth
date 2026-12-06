import { useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Tooltip, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/vayu/CitySelect";
import { DemoNotice, AqiBadge } from "@/components/vayu/brand";
import { useVayu } from "@/context/AppContext";
import { AQI_BANDS, getBand } from "@/data/aqi";
import { CITIES } from "@/data/cities";

const FlyTo = ({ city }) => {
  const map = useMap();
  useEffect(() => {
    map.flyTo([city.lat, city.lng], city.country === "IN" ? Math.max(map.getZoom(), 6) : 5, { duration: 0.9 });
  }, [city, map]);
  return null;
};

export default function AqiMap() {
  const { city, setCityId, cityNow, overviewLive } = useVayu();
  const [layer, setLayer] = useState("aqi");
  const [region, setRegion] = useState("IN");

  const points = useMemo(() => CITIES.map((c) => ({ c, cur: cityNow(c) })), [cityNow]);
  const value = (cur) => (layer === "aqi" ? cur.aqi : layer === "pm25" ? cur.pm25 : cur.pm10);
  const colorOf = (cur) => getBand(cur.aqi).color;
  const list = points.filter((p) => region === "ALL" || p.c.country === region).sort((a, b) => b.cur.aqi - a.cur.aqi);

  return (
    <div>
      <PageHeader eyebrow="Interactive map" title="AQI map" subtitle="Compare air quality across Indian cities and international hubs." />
      <DemoNotice scope="cities" className="mb-6" />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={layer} onValueChange={setLayer}>
          <TabsList className="bg-emerald-50">
            {[["aqi", "AQI"], ["pm25", "PM2.5"], ["pm10", "PM10"]].map(([k, l]) => (
              <TabsTrigger key={k} value={k} data-testid={`map-layer-${k}`} className="data-[state=active]:bg-emerald-800 data-[state=active]:text-white">{l}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Tabs value={region} onValueChange={setRegion}>
          <TabsList className="bg-emerald-50">
            {[["IN", "India"], ["ALL", "Worldwide"]].map(([k, l]) => (
              <TabsTrigger key={k} value={k} data-testid={`map-region-${k}`} className="data-[state=active]:bg-emerald-800 data-[state=active]:text-white">{l}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="vh-card relative z-0 overflow-hidden p-2 lg:col-span-8" data-testid="aqi-map-card">
          <MapContainer center={[22.5, 79]} zoom={5} minZoom={2} scrollWheelZoom style={{ height: 520, width: "100%" }} key={region}>
            <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <FlyTo city={city} />
            {list.map(({ c, cur }) => (
              <CircleMarker
                key={c.id}
                center={[c.lat, c.lng]}
                radius={c.id === city.id ? 17 : 13}
                pathOptions={{ color: c.id === city.id ? "#062319" : "#ffffff", weight: c.id === city.id ? 3 : 2, fillColor: colorOf(cur), fillOpacity: 0.9 }}
                eventHandlers={{ click: () => setCityId(c.id) }}
              >
                <Tooltip direction="top" offset={[0, -8]} opacity={1}>
                  <div className="text-xs">
                    <b>{c.name}</b><br />AQI {cur.aqi} · {getBand(cur.aqi).label}<br />PM2.5 {cur.pm25} · PM10 {cur.pm10}<br /><i>{cur.live ? "Live model data" : "Demo data"}</i>
                  </div>
                </Tooltip>
              </CircleMarker>
            ))}
          </MapContainer>
          <div className="absolute bottom-5 left-5 z-[500] hidden rounded-xl border border-emerald-100 bg-white/90 p-3 shadow-md backdrop-blur sm:block" data-testid="map-legend">
            {AQI_BANDS.map((b) => (
              <div key={b.key} className="flex items-center gap-2 text-[11px] text-slate-600"><span className="h-2.5 w-2.5 rounded-full" style={{ background: b.color }} />{b.label}</div>
            ))}
          </div>
        </div>

        <div className="vh-card p-5 lg:col-span-4" data-testid="map-station-list">
          <p className="vh-eyebrow">Locations</p>
          <h3 className="mb-3 font-display text-lg font-bold text-emerald-950">Ranked by AQI</h3>
          <div className="vh-scroll max-h-[440px] space-y-1.5 overflow-y-auto pr-1">
            {list.map(({ c, cur }) => (
              <button key={c.id} onClick={() => setCityId(c.id)} data-testid={`map-list-${c.id}`} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-emerald-50 ${c.id === city.id ? "bg-emerald-50 ring-1 ring-emerald-300" : ""}`}>
                <span className="h-3 w-3 rounded-full" style={{ background: colorOf(cur) }} />
                <span className="flex-1 font-medium text-emerald-950">{c.name}</span>
                <span className="font-display font-bold text-emerald-950">{value(cur)}</span>
                <AqiBadge aqi={cur.aqi} className="hidden xl:inline-flex" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
