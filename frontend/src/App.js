import "@/App.css";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Show } from "@clerk/react";
import { Toaster } from "@/components/ui/sonner";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import AppShell from "@/components/vayu/AppShell";
import Landing from "@/pages/Landing";
import { SignInPage, SignUpPage } from "@/pages/AuthPages";
import Overview from "@/pages/Overview";
import AirQuality from "@/pages/AirQuality";
import Forecast from "@/pages/Forecast";
import HealthInsights from "@/pages/HealthInsights";
import AqiMap from "@/pages/AqiMap";
import Assistant from "@/pages/Assistant";
import Alerts from "@/pages/Alerts";
import Profile from "@/pages/Profile";
import Settings from "@/pages/Settings";

const Protected = () => (
  <>
    <Show when="signed-in"><AppShell /></Show>
    <Show when="signed-out"><Navigate to="/sign-in" replace /></Show>
  </>
);

function App() {
  return (
    <BrowserRouter>
      <ClerkAuthProvider>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/sign-in/*" element={<SignInPage />} />
          <Route path="/sign-up/*" element={<SignUpPage />} />
          <Route path="/dashboard" element={<Protected />}>
            <Route index element={<Overview />} />
            <Route path="air-quality" element={<AirQuality />} />
            <Route path="forecast" element={<Forecast />} />
            <Route path="health-insights" element={<HealthInsights />} />
            <Route path="map" element={<AqiMap />} />
            <Route path="ai-assistant" element={<Assistant />} />
            <Route path="alerts" element={<Alerts />} />
            <Route path="profile" element={<Profile />} />
            <Route path="settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toaster richColors position="top-right" />
      </ClerkAuthProvider>
    </BrowserRouter>
  );
}

export default App;
