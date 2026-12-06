import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { useApi } from "@/lib/api";
import { DEFAULT_CITY_ID, getCity } from "@/data/cities";
import { getCurrent, getForecast72, getHistory24, getRisk } from "@/data/aqi";

const DEFAULT_PROFILE = {
  display_name: "",
  age_group: "adult",
  conditions: [],
  activity_level: "moderate",
  home_city: DEFAULT_CITY_ID,
  alerts: { aqi_threshold: 150, pm25_threshold: 60, channels: { email: true, push: true, sms: false, whatsapp: false }, daily_digest: true },
  settings: { temp_unit: "C", aqi_standard: "NAQI", default_city: DEFAULT_CITY_ID, compact_mode: false },
};

const Ctx = createContext(null);
export const useVayu = () => useContext(Ctx);

export const AppProvider = ({ children }) => {
  const api = useApi();
  const { user } = useUser();
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [profileReady, setProfileReady] = useState(false);
  const [cityId, setCityIdState] = useState(() => localStorage.getItem("vh_city") || null);

  useEffect(() => {
    let alive = true;
    api.get("/profile")
      .then((p) => {
        if (!alive) return;
        setProfile(p);
        setCityIdState((c) => c || p.settings.default_city || p.home_city);
      })
      .catch(() => alive && setCityIdState((c) => c || DEFAULT_CITY_ID))
      .finally(() => alive && setProfileReady(true));
    return () => { alive = false; };
  }, [api]);

  const setCityId = useCallback((id) => {
    localStorage.setItem("vh_city", id);
    setCityIdState(id);
  }, []);

  const saveProfile = useCallback(
    async (next, message = "Saved") => {
      setProfile(next);
      try {
        await api.put("/profile", next);
        toast.success(message);
      } catch {
        toast.error("Could not save. Please try again.");
      }
    },
    [api],
  );

  const city = getCity(cityId || DEFAULT_CITY_ID);
  const value = useMemo(() => {
    const current = getCurrent(city);
    return { city, cityId: city.id, setCityId, profile, profileReady, saveProfile, user, current, history24: getHistory24(city), forecast: getForecast72(city), risk: getRisk(current.aqi, profile) };
  }, [city, setCityId, profile, profileReady, saveProfile, user]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export const firstName = (user, profile) => profile?.display_name?.split(" ")[0] || user?.firstName || "there";
