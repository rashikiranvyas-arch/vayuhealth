import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/auth/me").then((r) => setUser(r.user)).catch(() => setUser(null)).finally(() => setLoading(false));
    const onUnauth = () => setUser(null);
    window.addEventListener("vh-unauthorized", onUnauth);
    return () => window.removeEventListener("vh-unauthorized", onUnauth);
  }, []);

  const login = useCallback(async (email, password) => {
    const r = await api.post("/auth/login", { email, password });
    setUser(r.user);
    return r.user;
  }, []);

  const register = useCallback(async (payload) => {
    const r = await api.post("/auth/register", payload);
    setUser(r.user);
    return r.user;
  }, []);

  const logout = useCallback(async () => {
    try { await api.post("/auth/logout"); } finally { setUser(null); localStorage.removeItem("vh_city"); }
  }, []);

  const deleteAccount = useCallback(async (password) => {
    const id = user?.id;
    await api.del("/me", { password });
    ["vh_city", `vh_notifs_${id}`, `vh_alert_seen_${id}`].forEach((k) => localStorage.removeItem(k));
  }, [user]);

  const value = useMemo(() => ({ user, setUser, loading, login, register, logout, deleteAccount }), [user, loading, login, register, logout, deleteAccount]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};
