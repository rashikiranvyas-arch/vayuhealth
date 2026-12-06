import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Bot, Briefcase, CalendarClock, HeartPulse, LayoutDashboard, LogOut, MapPin, Route as RouteIcon, Menu, Settings, ShieldCheck, Stethoscope, User, Wind } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { NotificationProvider } from "@/context/NotificationContext";
import { NotificationBell } from "@/components/vayu/NotificationBell";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Logo, DemoBadge } from "@/components/vayu/brand";
import { ErrorBoundary } from "@/components/vayu/ErrorBoundary";
import { LocationBanner } from "@/components/vayu/LocationBanner";
import { AppProvider, useVayu } from "@/context/AppContext";
import { getBand } from "@/data/aqi";

export const NAV = [
  { name: "Overview", path: "/dashboard", icon: LayoutDashboard, end: true, id: "overview" },
  { name: "Air Quality", path: "/dashboard/air-quality", icon: Wind, id: "air-quality" },
  { name: "Forecast", path: "/dashboard/forecast", icon: CalendarClock, id: "forecast" },
  { name: "Health Insights", path: "/dashboard/health-insights", icon: HeartPulse, id: "health-insights" },
  { name: "AQI Map", path: "/dashboard/map", icon: MapPin, id: "aqi-map" },
  { name: "Commute Compare", path: "/dashboard/commute", icon: RouteIcon, id: "commute" },
  { name: "Nearby Care", path: "/dashboard/care", icon: Stethoscope, id: "nearby-care" },
  { name: "AI Assistant", path: "/dashboard/ai-assistant", icon: Bot, id: "ai-assistant" },
  { name: "For Business", path: "/dashboard/business", icon: Briefcase, id: "business" },
  { name: "Profile", path: "/dashboard/profile", icon: User, id: "profile" },
  { name: "Settings", path: "/dashboard/settings", icon: Settings, id: "settings" },
];

const ADMIN_NAV = { name: "Admin", path: "/dashboard/admin", icon: ShieldCheck, id: "admin" };

const NavList = ({ onNavigate }) => {
  const { user } = useAuth();
  return (
  <nav className="flex flex-col gap-1" aria-label="Main">
    {(user?.is_admin ? [...NAV, ADMIN_NAV] : NAV).map(({ name, path, icon: Icon, end, id }) => (
      <NavLink
        key={id}
        to={path}
        end={end}
        onClick={onNavigate}
        data-testid={`nav-${id}`}
        className={({ isActive }) =>
          `group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors duration-200 ${isActive ? "bg-emerald-800 text-white shadow-sm" : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"}`
        }
      >
        <Icon className="h-[18px] w-[18px]" />
        {name}
      </NavLink>
    ))}
  </nav>
  );
};

const SidebarBody = ({ onNavigate }) => {
  const { current, city, dataStatus } = useVayu();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const b = getBand(current.aqi);
  const handleLogout = async () => {
    await logout().catch(() => {});
    onNavigate?.();
    toast.success("You have been logged out");
    navigate("/sign-in", { replace: true });
  };
  return (
    <div className="vh-scroll flex h-full flex-col justify-between gap-5 overflow-y-auto p-5">
      <div className="space-y-6">
        <Logo to="/" />
        <NavList onNavigate={onNavigate} />
      </div>
      <div className="space-y-4">
        <div className="rounded-2xl p-4" style={{ background: b.bg, border: `1px solid ${b.border}` }}>
          <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: b.text }}>{city.name} now</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-3xl font-extrabold text-emerald-950">{current.aqi}</span>
            <span className="text-sm font-semibold" style={{ color: b.text }}>{b.label}</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">{dataStatus.mode === "live" ? "Live data" : dataStatus.mode === "loading" ? "Loading…" : "Demonstration data"}</p>
        </div>
        <div className="rounded-xl border border-[#e5eee9] p-2.5" data-testid="account-box">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-800 text-sm font-bold text-white">{(user?.full_name || "?").charAt(0).toUpperCase()}</span>
            <div className="min-w-0">
              <p data-testid="account-name" className="truncate text-sm font-semibold text-emerald-950">{user?.full_name}</p>
              <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
            </div>
          </div>
          <button onClick={handleLogout} data-testid="logout-button" className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-[#e5eee9] py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700">
            <LogOut className="h-4 w-4" /> Log out
          </button>
        </div>
      </div>
    </div>
  );
};

const Shell = () => {
  const [open, setOpen] = useState(false);
  const { dataStatus } = useVayu();
  const { pathname } = useLocation();
  const fullBleed = pathname.endsWith("/ai-assistant");
  return (
    <div className="flex h-screen overflow-hidden bg-[#f6faf7]">
      <aside data-testid="sidebar" className="hidden w-64 shrink-0 border-r border-[#e3ece7] bg-white lg:block">
        <SidebarBody />
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 bg-white p-0" data-testid="mobile-sidebar">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Main navigation menu</SheetDescription>
          <SidebarBody onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#e3ece7] bg-white/80 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button data-testid="mobile-menu-button" aria-label="Open navigation" onClick={() => setOpen(true)} className="grid h-9 w-9 place-items-center rounded-lg border border-[#e3ece7] text-emerald-900 lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden"><Logo to="/dashboard" /></div>
            <p data-testid="data-source-line" className="hidden text-xs text-slate-500 lg:block">{dataStatus.line}</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:block"><DemoBadge /></div>
            <NotificationBell />
          </div>
        </header>
        <LocationBanner />
        <main data-testid="main-content" className={`min-h-0 flex-1 ${fullBleed ? "overflow-hidden" : "overflow-y-auto"}`}>
          <div className={fullBleed ? "h-full" : "mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8"}>
            <ErrorBoundary resetKey={pathname}><Outlet /></ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
};

export default function AppShell() {
  return (
    <AppProvider>
      <NotificationProvider>
        <Shell />
      </NotificationProvider>
    </AppProvider>
  );
}
