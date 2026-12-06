import { useEffect, useMemo, useState } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/vayu/CitySelect";
import { useVayu } from "@/context/AppContext";
import { COUNTRIES, CITIES } from "@/data/cities";

const AGES = [["child", "Child (under 14)"], ["adult", "Adult"], ["senior", "Older adult (60+)"], ["pregnant", "Pregnancy"]];
const ACTIVITY = [["low", "Mostly indoors"], ["moderate", "Moderate outdoor time"], ["high", "Frequent outdoor exercise / outdoor work"]];
const CONDITIONS = [["asthma", "Asthma"], ["copd", "COPD / bronchitis"], ["allergy", "Allergic rhinitis"], ["heart", "Heart condition"]];
const PHONE_RE = /^\+?[0-9 \-()]{7,20}$/;

export default function Profile() {
  const { profile, saveProfile, user } = useVayu();
  const [p, setP] = useState(profile);
  const [saving, setSaving] = useState(false);
  useEffect(() => setP(profile), [profile]);

  const countries = Object.values(COUNTRIES);
  const states = useMemo(() => [...new Set(CITIES.filter((c) => COUNTRIES[c.country] === p.country).map((c) => c.region))], [p.country]);
  const cities = useMemo(() => CITIES.filter((c) => COUNTRIES[c.country] === p.country && c.region === p.state), [p.country, p.state]);
  const nameErr = p.display_name.trim().length < 2 ? "Enter your full name" : "";
  const phoneErr = p.phone && !PHONE_RE.test(p.phone) ? "Enter a valid phone number" : "";

  const toggle = (c) => setP({ ...p, conditions: p.conditions.includes(c) ? p.conditions.filter((x) => x !== c) : [...p.conditions, c] });
  const save = async () => {
    if (nameErr || phoneErr) return;
    setSaving(true);
    await saveProfile({ ...p, settings: { ...p.settings, default_city: p.home_city } }, "Profile saved");
    setSaving(false);
  };

  return (
    <div>
      <PageHeader eyebrow="Profile" title="Your profile" subtitle="Your account details and health profile personalise your risk score, precautions and assistant replies." showCity={false} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="vh-card h-fit p-6" data-testid="profile-identity-card">
          <div className="flex items-center gap-4">
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-emerald-800 font-display text-2xl font-bold text-white">{(profile.display_name || user?.full_name || "?").charAt(0).toUpperCase()}</span>
            <div className="min-w-0">
              <p data-testid="profile-display-name" className="truncate font-display text-lg font-bold text-emerald-950">{profile.display_name}</p>
              <p className="truncate text-sm text-slate-500" data-testid="profile-email">{profile.email}</p>
            </div>
          </div>
          <p className="mt-5 text-xs text-slate-500">Member since {user?.created_at ? new Date(user.created_at).toLocaleDateString([], { month: "long", year: "numeric" }) : "—"}. Your email is your login and cannot be changed here.</p>
        </div>

        <div className="vh-card space-y-6 p-6 lg:col-span-2" data-testid="profile-form">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="display_name">Full name</Label>
              <Input id="display_name" data-testid="profile-name-input" value={p.display_name} maxLength={80} onChange={(e) => setP({ ...p, display_name: e.target.value })} className="h-11 rounded-xl" />
              {nameErr && <p data-testid="profile-name-error" className="text-xs text-red-600">{nameErr}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile_email">Email</Label>
              <Input id="profile_email" data-testid="profile-email-input" value={profile.email} readOnly disabled className="h-11 rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone number (optional)</Label>
              <Input id="phone" data-testid="profile-phone-input" type="tel" value={p.phone} maxLength={20} onChange={(e) => setP({ ...p, phone: e.target.value })} placeholder="+91 98765 43210" className="h-11 rounded-xl" />
              {phoneErr && <p data-testid="profile-phone-error" className="text-xs text-red-600">{phoneErr}</p>}
            </div>
            <div className="space-y-2">
              <Label>Preferred location</Label>
              <Select value={p.home_city} onValueChange={(v) => setP({ ...p, home_city: v })}>
                <SelectTrigger data-testid="profile-home-city" className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72">{CITIES.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Country</Label>
              <Select value={p.country || undefined} onValueChange={(v) => setP({ ...p, country: v, state: "", city: "" })}>
                <SelectTrigger data-testid="profile-country" className="h-11 rounded-xl"><SelectValue placeholder="Select country" /></SelectTrigger>
                <SelectContent>{countries.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>State / region</Label>
              <Select value={p.state || undefined} onValueChange={(v) => setP({ ...p, state: v, city: "" })} disabled={!p.country}>
                <SelectTrigger data-testid="profile-state" className="h-11 rounded-xl"><SelectValue placeholder="Select state" /></SelectTrigger>
                <SelectContent className="max-h-72">{states.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>City</Label>
              <Select value={p.city || undefined} onValueChange={(v) => setP({ ...p, city: v })} disabled={!p.state}>
                <SelectTrigger data-testid="profile-city" className="h-11 rounded-xl"><SelectValue placeholder="Select city" /></SelectTrigger>
                <SelectContent>{cities.map((c) => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Age group</Label>
              <Select value={p.age_group} onValueChange={(v) => setP({ ...p, age_group: v })}>
                <SelectTrigger data-testid="profile-age-group" className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
                <SelectContent>{AGES.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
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
          <Button data-testid="save-profile-button" disabled={saving || !!nameErr || !!phoneErr} onClick={save} className="rounded-xl bg-emerald-700 px-6 hover:bg-emerald-800"><Save className="mr-2 h-4 w-4" />Save profile</Button>
        </div>
      </div>
    </div>
  );
}
