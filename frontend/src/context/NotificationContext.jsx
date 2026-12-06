import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useVayu } from "@/context/AppContext";
import { buildAlerts } from "@/data/alerts";

const Ctx = createContext(null);
export const useNotifications = () => useContext(Ctx);

const MAX_ITEMS = 30;

const load = (key) => {
  try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
};

export const NotificationProvider = ({ children }) => {
  const { user, city, current, forecast, profile, profileReady, dataStatus } = useVayu();
  const storeKey = `vh_notifs_${user?.id}`;
  const seenKey = `vh_alert_seen_${user?.id}`;
  const [items, setItems] = useState(() => load(storeKey));
  const seen = useRef(new Set(load(seenKey)));
  const lastCity = useRef(null);
  const prefs = profile.alerts;

  useEffect(() => { localStorage.setItem(storeKey, JSON.stringify(items)); }, [items, storeKey]);

  useEffect(() => {
    if (dataStatus.mode === "loading" || !profileReady) return;
    const alerts = buildAlerts({ city, current, forecast, prefs });
    const cityChanged = lastCity.current !== null && lastCity.current !== city.id;
    lastCity.current = city.id;
    const fresh = alerts.filter((a) => cityChanged || !seen.current.has(a.key));
    alerts.forEach((a) => seen.current.add(a.key));
    localStorage.setItem(seenKey, JSON.stringify([...seen.current].slice(-100)));
    const pushOn = prefs.channels.push;

    if (!fresh.length) {
      if (cityChanged && pushOn) toast.success(`Air in ${city.name} is within your limits`, { description: `AQI ${current.aqi}. No alerts for the next 72 hours.` });
      return;
    }
    const stamp = Date.now();
    setItems((prev) => [
      ...fresh.map((a, i) => ({ id: `${stamp}-${i}`, ts: stamp, level: a.level, title: a.title, body: a.body, city: city.name, source: dataStatus.mode, read: false })),
      ...prev,
    ].slice(0, MAX_ITEMS));
    if (pushOn) {
      fresh.forEach((a) => (a.level === "high" ? toast.error : toast.warning)(a.title, { description: a.body, duration: 9000 }));
    }
  }, [city, current, forecast, prefs, profileReady, dataStatus.mode, seenKey]);

  const markAllRead = useCallback(() => setItems((p) => p.map((i) => ({ ...i, read: true }))), []);
  const clear = useCallback(() => setItems([]), []);
  const value = useMemo(() => ({ items, unread: items.filter((i) => !i.read).length, markAllRead, clear }), [items, markAllRead, clear]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};
