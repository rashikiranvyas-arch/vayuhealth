import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { DEFAULT_CITY_ID, getCity } from "@/data/cities";
import { getCurrent, getForecast72, getHistory24, getRisk } from "@/data/aqi";

const DEFAULT_PROFILE = {
  display_name: "", email: "", phone: "", country: "India", state: "", city: "",
  age_group: "adult", conditions: [], activity_level: "moderate", home_city: DEFAULT_CITY_ID,
  alerts: { aqi_threshold: 150, pm25_threshold: 60, channels: { email: true, push: true, sms: false, whatsapp: false }, daily_digest: true },
  settings: { temp_unit: "C", aqi_standard: "NAQI", default_city: DEFAULT_CITY_ID, language: "en" },
};

const compose = (p, pr) => ({
  display_name: p.full_name, email: p.email, phone: p.phone || "", country: p.country || "", state: p.state || "", city: p.city || "",
  home_city: p.preferred_location, age_group: p.age_group, conditions: p.conditions, activity_level: p.activity_level,
  alerts: pr.notifications,
  settings: { temp_unit: pr.temp_unit, aqi_standard: pr.aqi_unit, default_city: p.preferred_location, language: pr.language },
});

const Ctx = createContext(null);
export const useVayu = () => useContext(Ctx);

export const AppProvider = ({ children }) => {
  const { user, setUser } = useAuth();
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [profileReady, setProfileReady] = useState(false);
  const [cityId, setCityIdState] = useState(() => localStorage.getItem("vh_city") || null);

  useEffect(() => {
    let alive = true;
    Promise.all([api.get("/me/profile"), api.get("/me/preferences")])
      .then(([p, pr]) => {
        if (!alive) return;
        const c = compose(p, pr);
        setProfile(c);
        setCityIdState((cur) => cur || c.home_city);
      })
      .catch(() => alive && setCityIdState((cur) => cur || DEFAULT_CITY_ID))
      .finally(() => alive && setProfileReady(true));
    return () => { alive = false; };
  }, []);

  const setCityId = useCallback((id) => {
    localStorage.setItem("vh_city", id);
    setCityIdState(id);
  }, []);

  const saveProfile = useCallback(
    async (next, message = "Saved") => {
      const name = (next.display_name || "").trim();
      try {
        const [p, pr] = await Promise.all([
          api.put("/me/profile", {
            ...(name.length >= 2 ? { full_name: name } : {}),
            phone: next.phone || "", country: next.country || "", state: next.state || "", city: next.city || "",
            preferred_location: next.home_city, age_group: next.age_group, conditions: next.conditions, activity_level: next.activity_level,
          }),
          api.put("/me/preferences", {
            temp_unit: next.settings.temp_unit, aqi_unit: next.settings.aqi_standard, language: next.settings.language || "en",
            notifications: next.alerts,
          }),
        ]);
        setProfile(compose(p, pr));
        setUser((u) => (u ? { ...u, full_name: p.full_name } : u));
        toast.success(message);
        return true;
      } catch (e) {
        toast.error(e.message || "Could not save. Please try again.");
        return false;
      }
    },
    [setUser],
  );

  const city = getCity(cityId || DEFAULT_CITY_ID);
  const value = useMemo(() => {
    const current = getCurrent(city);
    return { city, cityId: city.id, setCityId, profile, profileReady, saveProfile, user, current, history24: getHistory24(city), forecast: getForecast72(city), risk: getRisk(current.aqi, profile) };
  }, [city, setCityId, profile, profileReady, saveProfile, user]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export const firstName = (user, profile) => (profile?.display_name || user?.full_name || "there").split(" ")[0];
