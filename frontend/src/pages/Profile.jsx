import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/vayu/CitySelect";
import { useVayu } from "@/context/AppContext";
import { CITIES } from "@/data/cities";

const AGES = [["child", "Child (under 14)"], ["adult", "Adult"], ["senior", "Older adult (60+)"], ["pregnant", "Pregnancy"]];
const ACTIVITY = [["low", "Mostly indoors"], ["moderate", "Moderate outdoor time"], ["high", "Frequent outdoor exercise / outdoor work"]];
const CONDITIONS = [["asthma", "Asthma"], ["copd", "COPD / bronchitis"], ["allergy", "Allergic rhinitis"], ["heart", "Heart condition"]];

export default function Profile() {
  const { profile, saveProfile, user } = useVayu();
  const [p, setP] = useState(profile);
  useEffect(() => setP(profile), [profile]);
  const toggle = (c) => setP({ ...p, conditions: p.conditions.includes(c) ? p.conditions.filter((x) => x !== c) : [...p.conditions, c] });
  const email = user?.primaryEmailAddress?.emailAddress;

  return (
    <div>
      <PageHeader eyebrow="Profile" title="Your health profile" subtitle="This personalises your risk score, precautions and assistant replies." showCity={false} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="vh-card h-fit p-6" data-testid="profile-identity-card">
          <div className="flex items-center gap-4">
            {user?.imageUrl ? <img src={user.imageUrl} alt="" className="h-16 w-16 rounded-2xl object-cover" /> : <span className="h-16 w-16 rounded-2xl bg-emerald-100" />}
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-bold text-emerald-950">{p.display_name || user?.fullName || "Your name"}</p>
              <p className="truncate text-sm text-slate-500" data-testid="profile-email">{email}</p>
            </div>
          </div>
          <p className="mt-5 text-xs text-slate-500">Manage your sign-in details and password from the account menu in the sidebar.</p>
        </div>

        <div className="vh-card space-y-6 p-6 lg:col-span-2" data-testid="profile-form">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="display_name">Display name</Label>
              <Input id="display_name" data-testid="profile-name-input" value={p.display_name} maxLength={80} onChange={(e) => setP({ ...p, display_name: e.target.value })} placeholder={user?.fullName || "Your name"} className="h-11 rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label>Home city</Label>
              <Select value={p.home_city} onValueChange={(v) => setP({ ...p, home_city: v })}>
                <SelectTrigger data-testid="profile-home-city" className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72">{CITIES.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Age group</Label>
              <Select value={p.age_group} onValueChange={(v) => setP({ ...p, age_group: v })}>
                <SelectTrigger data-testid="profile-age-group" className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
                <SelectContent>{AGES.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Outdoor activity</Label>
              <Select value={p.activity_level} onValueChange={(v) => setP({ ...p, activity_level: v })}>
                <SelectTrigger data-testid="profile-activity" className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
                <SelectContent>{ACTIVITY.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Health conditions</Label>
            <div className="mt-3 flex flex-wrap gap-2">
              {CONDITIONS.map(([v, l]) => {
                const on = p.conditions.includes(v);
                return (
                  <button type="button" key={v} onClick={() => toggle(v)} aria-pressed={on} data-testid={`condition-${v}`} className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${on ? "border-emerald-700 bg-emerald-800 text-white" : "border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50"}`}>{l}</button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-500">Optional. Stored only to personalise advice; not shared.</p>
          </div>
          <Button data-testid="save-profile-button" onClick={() => saveProfile(p, "Profile saved")} className="rounded-xl bg-emerald-700 px-6 hover:bg-emerald-800"><Save className="mr-2 h-4 w-4" />Save profile</Button>
        </div>
      </div>
    </div>
  );
}
