import { useEffect, useState } from "react";
import { Globe2, Loader2, Save, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/vayu/CitySelect";
import { DemoNotice } from "@/components/vayu/brand";
import { useVayu } from "@/context/AppContext";
import { CITIES } from "@/data/cities";

export default function Settings() {
  const { profile, saveProfile, setCityId } = useVayu();
  const [s, setS] = useState(profile.settings);
  const { deleteAccount, setUser } = useAuth();
  const navigate = useNavigate();
  const [delOpen, setDelOpen] = useState(false);
  const [delPw, setDelPw] = useState("");
  const [delErr, setDelErr] = useState("");
  const [delBusy, setDelBusy] = useState(false);

  const confirmDelete = async () => {
    setDelBusy(true);
    setDelErr("");
    try {
      await deleteAccount(delPw);
      toast.success("Your account and all saved data were permanently deleted");
      navigate("/", { replace: true });
      setUser(null);
    } catch (e) {
      setDelErr(e.message);
    } finally {
      setDelBusy(false);
    }
  };
  useEffect(() => setS(profile.settings), [profile.settings]);

  const save = () => {
    setCityId(s.default_city);
    saveProfile({ ...profile, home_city: s.default_city, settings: s }, "Settings saved");
  };

  return (
    <div>
      <PageHeader eyebrow="Settings" title="App settings" subtitle="Units, standards and defaults." showCity={false} />
      <DemoNotice className="mb-6" />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="vh-card space-y-6 p-6" data-testid="settings-form">
          <div className="space-y-2">
            <Label>Default location</Label>
            <Select value={s.default_city} onValueChange={(v) => setS({ ...s, default_city: v })}>
              <SelectTrigger data-testid="settings-default-city" className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-72">{CITIES.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-3">
            <Label>Temperature unit</Label>
            <RadioGroup value={s.temp_unit} onValueChange={(v) => setS({ ...s, temp_unit: v })} className="flex gap-3">
              {[["C", "Celsius (°C)"], ["F", "Fahrenheit (°F)"]].map(([v, l]) => (
                <label key={v} htmlFor={`unit-${v}`} className={`flex flex-1 cursor-pointer items-center gap-2 rounded-xl border px-4 py-3 text-sm ${s.temp_unit === v ? "border-emerald-600 bg-emerald-50" : "border-[#e5eee9]"}`}>
                  <RadioGroupItem id={`unit-${v}`} value={v} data-testid={`temp-unit-${v}`} />{l}
                </label>
              ))}
            </RadioGroup>
          </div>
          <div className="space-y-3">
            <Label>AQI standard</Label>
            <RadioGroup value={s.aqi_standard} onValueChange={(v) => setS({ ...s, aqi_standard: v })} className="space-y-2">
              <label htmlFor="std-naqi" className="flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 px-4 py-3 text-sm">
                <RadioGroupItem id="std-naqi" value="NAQI" data-testid="aqi-standard-naqi" />India NAQI (CPCB)
              </label>
              <label htmlFor="std-epa" className="flex items-center gap-2 rounded-xl border border-[#e5eee9] px-4 py-3 text-sm text-slate-400">
                <RadioGroupItem id="std-epa" value="EPA" disabled data-testid="aqi-standard-epa" />US EPA AQI <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-500">Coming soon</span>
              </label>
            </RadioGroup>
          </div>
          <Button data-testid="save-settings-button" onClick={save} className="rounded-xl bg-emerald-700 px-6 hover:bg-emerald-800"><Save className="mr-2 h-4 w-4" />Save settings</Button>
        </div>

        <div className="space-y-5">
          <div className="vh-card p-6" data-testid="about-data-card">
            <p className="vh-eyebrow">About the data</p>
            <h3 className="mb-2 font-display text-lg font-bold text-emerald-950">Live data sources</h3>
            <p className="text-sm leading-relaxed text-slate-600">Weather, forecasts and air quality come from Open-Meteo (air quality is a CAMS atmospheric model estimate, not a ground sensor). WAQI station observations are used when a WAQI token is configured. If a provider is unavailable, VayuHealth shows clearly labelled demonstration data. Values are informational and not an official bulletin or a replacement for CPCB or local authority data.</p>
          </div>
          <div className="vh-card border-red-200 p-6" data-testid="danger-zone-card">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-red-700">Danger zone</p>
            <h3 className="mb-2 mt-1 font-display text-lg font-bold text-emerald-950">Delete account</h3>
            <p className="text-sm leading-relaxed text-slate-600">Permanently deletes your account, profile, preferences, AI assistant history and saved places, plus any business profile, facility listing and workplaces. Payment and subscription records are kept for accounting. This cannot be undone.</p>
            <Button variant="outline" data-testid="delete-account-button" onClick={() => { setDelPw(""); setDelErr(""); setDelOpen(true); }} className="mt-4 rounded-xl border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800"><Trash2 className="mr-2 h-4 w-4" />Delete my account</Button>
          </div>
          <div className="vh-card p-6" data-testid="expansion-card">
            <div className="flex items-center gap-2"><Globe2 className="h-5 w-5 text-emerald-600" /><h3 className="font-display text-lg font-bold text-emerald-950">Ready for international expansion</h3></div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">VayuHealth is India-first with {CITIES.filter((c) => c.country === "IN").length} Indian locations, and the location model already supports other countries and AQI standards (Singapore and London are included as examples).</p>
          </div>
        </div>
      </div>
      <AlertDialog open={delOpen} onOpenChange={setDelOpen}>
        <AlertDialogContent data-testid="delete-account-dialog" className="w-[calc(100%-2rem)] rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account permanently?</AlertDialogTitle>
            <AlertDialogDescription>Enter your password to confirm. All your data will be erased and you will be logged out.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Input type="password" autoComplete="current-password" data-testid="delete-password-input" value={delPw} onChange={(e) => setDelPw(e.target.value)} placeholder="Your password" className="h-11 rounded-xl" />
            {delErr && <p role="alert" data-testid="delete-error" className="text-sm text-red-600">{delErr}</p>}
          </div>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setDelOpen(false)} data-testid="delete-cancel-button" className="rounded-xl">Cancel</Button>
            <Button onClick={confirmDelete} disabled={!delPw || delBusy} data-testid="delete-confirm-button" className="rounded-xl bg-red-600 hover:bg-red-700">{delBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete permanently"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
