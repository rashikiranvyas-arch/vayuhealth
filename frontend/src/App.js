import "@/App.css";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import AppShell from "@/components/vayu/AppShell";
import { ErrorBoundary } from "@/components/vayu/ErrorBoundary";
import Landing from "@/pages/Landing";
import { SignInPage, SignUpPage } from "@/pages/AuthPages";
import Overview from "@/pages/Overview";
import AirQuality from "@/pages/AirQuality";
import Forecast from "@/pages/Forecast";
import HealthInsights from "@/pages/HealthInsights";
import AqiMap from "@/pages/AqiMap";
import Assistant from "@/pages/Assistant";
import Profile from "@/pages/Profile";
import Settings from "@/pages/Settings";
import Commute from "@/pages/Commute";
import NearbyCare from "@/pages/NearbyCare";
import Business from "@/pages/Business";
import Admin from "@/pages/Admin";

const Protected = () => {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return <div className="grid h-screen place-items-center bg-[#f6faf7]" data-testid="auth-loading"><Loader2 className="h-8 w-8 animate-spin text-emerald-700" /></div>;
  }
  if (!user) return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  return <AppShell />;
};

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ErrorBoundary>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/sign-up" element={<SignUpPage />} />
          <Route path="/dashboard" element={<Protected />}>
            <Route index element={<Overview />} />
            <Route path="air-quality" element={<AirQuality />} />
            <Route path="forecast" element={<Forecast />} />
            <Route path="health-insights" element={<HealthInsights />} />
            <Route path="map" element={<AqiMap />} />
            <Route path="commute" element={<Commute />} />
            <Route path="care" element={<NearbyCare />} />
            <Route path="business" element={<Business />} />
            <Route path="admin" element={<Admin />} />
            <Route path="ai-assistant" element={<Assistant />} />
            <Route path="profile" element={<Profile />} />
            <Route path="settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </ErrorBoundary>
        <Toaster richColors position="bottom-right" />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
