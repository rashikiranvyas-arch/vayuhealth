import { LocateFixed, LocateOff, Loader2 } from "lucide-react";
import { useVayu } from "@/context/AppContext";

const Btn = ({ children, onClick, id }) => (
  <button type="button" data-testid={id} onClick={onClick} className="rounded-full border border-emerald-300 bg-white px-3 py-0.5 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-50">{children}</button>
);

const label = (p) => [p?.locality, p?.city, p?.state].filter(Boolean).join(", ") || "your current coordinates";
const when = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");

export const LocationBanner = () => {
  const { city, location: loc } = useVayu();
  const { mode, status, source, place, last, enable, disable, homeCity } = loc;
  let tone = "bg-emerald-50 text-emerald-900";
  let icon = <LocateFixed className="h-3.5 w-3.5 shrink-0" />;
  let text;
  let action;
  if (mode === "manual") {
    text = <>Manual location: <b data-testid="location-name">{city.name}</b>. Your device location is not being used.</>;
    action = <Btn id="location-enable-button" onClick={enable}>Use my location</Btn>;
  } else if (source === "locating") {
    icon = <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />;
    text = <>Detecting your location. VayuHealth uses it only to show local air quality and does not save it on our servers. Please allow the browser permission prompt.</>;
    action = <Btn id="location-manual-button" onClick={disable}>Choose a city instead</Btn>;
  } else if (source === "gps") {
    const lost = ["unavailable", "timeout", "denied"].includes(status);
    if (lost) tone = "bg-amber-50 text-amber-900";
    text = <>{lost ? "Location signal lost; showing your last detected position: " : "Your location: "}<b data-testid="location-name">{label(place)}</b>{place?.accuracy ? ` (±${place.accuracy} m)` : ""}{place && !place.resolved ? ". Place name lookup unavailable" : ""}.</>;
    action = <Btn id="location-stop-button" onClick={disable}>Stop tracking</Btn>;
  } else {
    tone = "bg-amber-50 text-amber-900";
    icon = <LocateOff className="h-3.5 w-3.5 shrink-0" />;
    const why = {
      denied: "Location permission was denied. Allow it in your browser's site settings, or pick a city manually.",
      unsupported: "This browser does not support location detection.",
      timeout: "Your device did not return a GPS fix in time.",
      unavailable: "Your device location is unavailable.",
    }[status] || "Your location could not be detected.";
    text = source === "previous"
      ? <>{why} Showing your <b>previously detected</b> location <b data-testid="location-name">{label(last?.place)}</b> (detected {when(last?.at)}), which may be out of date.</>
      : <>{why} Showing <b data-testid="location-name">{homeCity.name}</b>, the city saved in your profile or chosen manually. This is not your detected location.</>;
    action = <Btn id="location-retry-button" onClick={enable}>Try again</Btn>;
  }
  return (
    <div data-testid="location-banner" data-source={source} role="status" className={`flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#e3ece7] px-4 py-1.5 text-xs sm:px-6 lg:px-8 ${tone}`}>
      {icon}<span className="min-w-0 flex-1" data-testid="location-message">{text}</span>{action}
    </div>
  );
};
