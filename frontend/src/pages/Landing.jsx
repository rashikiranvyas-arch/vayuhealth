import { Link } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";

const Show = ({ when, children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  return (when === "signed-in") === !!user ? children : null;
};
import { ArrowRight, Bot, CalendarClock, HeartPulse, MapPin, ShieldCheck, Wind, BellRing, Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/vayu/brand";
import { AqiGauge } from "@/components/vayu/AqiGauge";
import { CITIES } from "@/data/cities";
import { getBand, getCurrent } from "@/data/aqi";

const HERO = "https://images.unsplash.com/photo-1542273917363-3b1817f69a2d?crop=entropy&cs=srgb&fm=jpg&q=70&w=1600";
const BREATHE = "https://images.unsplash.com/photo-1553949287-13682b04885f?crop=entropy&cs=srgb&fm=jpg&q=70&w=1000";

const LINKS = [["Features", "#features"], ["Cities", "#cities"], ["How it works", "#how"]];

const FEATURES = [
  { icon: Wind, title: "Air quality, decoded", text: "AQI, PM2.5, PM10, NO₂, SO₂, CO and O₃ against India NAAQS and WHO limits.", span: "md:col-span-2" },
  { icon: CalendarClock, title: "72-hour forecast", text: "Plan around the cleanest hours of the next three days." },
  { icon: HeartPulse, title: "Personal health risk", text: "Risk scores and precautions tuned to age, conditions and activity." },
  { icon: MapPin, title: "Interactive AQI map", text: "Compare Indian cities and international hubs on one map.", span: "md:col-span-2" },
  { icon: Bot, title: "AI health assistant", text: "Ask VayuBot whether it is safe to run, commute or open the windows." },
  { icon: BellRing, title: "Smart notifications", text: "Get notified in the app when air quality worsens or you move to a more polluted place." },
];

const Nav = () => (
  <header className="sticky top-0 z-40 border-b border-emerald-900/10 bg-white/80 backdrop-blur-xl">
    <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
      <Logo />
      <nav className="hidden items-center gap-8 md:flex">
        {LINKS.map(([l, h]) => <a key={l} href={h} data-testid={`landing-nav-${l.toLowerCase().replace(/\s/g, "-")}`} className="text-sm font-medium text-slate-600 transition-colors hover:text-emerald-800">{l}</a>)}
      </nav>
      <div className="hidden items-center gap-2 md:flex">
        <Show when="signed-out">
          <Button asChild variant="ghost" className="rounded-full text-emerald-900"><Link to="/sign-in" data-testid="landing-login-button">Log in</Link></Button>
          <Button asChild className="rounded-full bg-emerald-800 px-5 hover:bg-emerald-900"><Link to="/sign-up" data-testid="landing-signup-button">Sign up</Link></Button>
        </Show>
        <Show when="signed-in">
          <Button asChild className="rounded-full bg-emerald-800 px-5 hover:bg-emerald-900"><Link to="/dashboard" data-testid="landing-dashboard-button">Open dashboard</Link></Button>
        </Show>
      </div>
      <Sheet>
        <SheetTrigger asChild><button className="grid h-10 w-10 place-items-center rounded-lg border border-emerald-100 md:hidden" aria-label="Open menu" data-testid="landing-mobile-menu"><Menu className="h-5 w-5" /></button></SheetTrigger>
        <SheetContent side="right" className="bg-white">
          <SheetTitle className="sr-only">Menu</SheetTitle><SheetDescription className="sr-only">Site navigation</SheetDescription>
          <div className="mt-8 flex flex-col gap-4">
            {LINKS.map(([l, h]) => <a key={l} href={h} className="text-lg font-medium text-emerald-950">{l}</a>)}
            <Show when="signed-out">
              <Button asChild variant="outline" className="rounded-full"><Link to="/sign-in" data-testid="landing-mobile-login">Log in</Link></Button>
              <Button asChild className="rounded-full bg-emerald-800"><Link to="/sign-up" data-testid="landing-mobile-signup">Sign up</Link></Button>
            </Show>
            <Show when="signed-in"><Button asChild className="rounded-full bg-emerald-800"><Link to="/dashboard">Open dashboard</Link></Button></Show>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  </header>
);

export default function Landing() {
  const delhi = getCurrent(CITIES[0]);
  const chips = CITIES.filter((c) => ["delhi", "mumbai", "bengaluru", "chennai", "kolkata", "hyderabad", "pune", "ahmedabad", "jaipur", "lucknow", "shillong", "singapore"].includes(c.id)).map((c) => ({ c, aqi: getCurrent(c).aqi }));

  return (
    <div className="min-h-screen bg-white">
      <Nav />

      <section className="vh-grain relative overflow-hidden bg-[#062319]">
        <img src={HERO} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#062319] via-[#062319]/85 to-transparent" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-12 lg:px-8 lg:py-28">
          <div className="vh-rise lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 font-mono text-[11px] uppercase tracking-widest text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5" /> India-first · Environmental health intelligence
            </span>
            <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Know the air you breathe.<br /><span className="text-emerald-300">Protect the people you love.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-emerald-50/80 sm:text-lg">
              VayuHealth turns air quality, weather and your health profile into clear daily guidance: risk scores, 72-hour forecasts, precautions and an AI health assistant for cities across India.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Show when="signed-out">
                <Button asChild size="lg" className="rounded-full bg-emerald-400 px-8 text-emerald-950 hover:bg-emerald-300"><Link to="/sign-up" data-testid="hero-signup-button">Get started free <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                <Button asChild size="lg" variant="outline" className="rounded-full border-emerald-300/40 bg-transparent px-8 text-white hover:bg-white/10 hover:text-white"><Link to="/sign-in" data-testid="hero-login-button">Log in</Link></Button>
              </Show>
              <Show when="signed-in">
                <Button asChild size="lg" className="rounded-full bg-emerald-400 px-8 text-emerald-950 hover:bg-emerald-300"><Link to="/dashboard" data-testid="hero-dashboard-button">Open dashboard <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
              </Show>
            </div>
            <p className="mt-5 text-xs text-emerald-100/60">The sample card is demonstration data; the app itself uses live environmental data.</p>
          </div>

          <div className="vh-float lg:col-span-5" data-testid="hero-preview-card">
            <div className="rounded-3xl border border-white/10 bg-white p-6 shadow-2xl shadow-black/30">
              <div className="flex items-center justify-between">
                <p className="vh-eyebrow">New Delhi · sample</p>
                <span className="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-800">Demo data</span>
              </div>
              <AqiGauge aqi={delhi.aqi} size="sm" />
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                {[["PM2.5", delhi.pm25], ["PM10", delhi.pm10], ["Temp", `${Math.round(delhi.temp)}°`]].map(([l, v]) => (
                  <div key={l} className="rounded-xl bg-emerald-50 p-2.5"><p className="text-[10px] uppercase tracking-wider text-slate-500">{l}</p><p className="font-display text-lg font-bold text-emerald-950">{v}</p></div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
        <p className="vh-eyebrow">What you get</p>
        <h2 className="mt-3 max-w-2xl font-display text-3xl font-bold tracking-tight text-emerald-950 sm:text-4xl">Everything between a number on a screen and a decision for your day</h2>
        <div className="mt-12 grid gap-5 md:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, text, span }) => (
            <div key={title} data-testid={`feature-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`} className={`vh-card group p-7 ${span || ""}`}>
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-100 text-emerald-800 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110"><Icon className="h-5 w-5" /></span>
              <h3 className="mt-5 font-display text-lg font-bold text-emerald-950">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="cities" className="bg-[#f3f9f5] py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="vh-eyebrow">Cities & locations</p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-emerald-950 sm:text-4xl">Built for India, ready for the world</h2>
          <p className="mt-3 max-w-2xl text-slate-600">{CITIES.filter((c) => c.country === "IN").length} Indian locations today, with international hubs already supported. Sample demonstration values on this page:</p>
          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="landing-city-chips">
            {chips.map(({ c, aqi }) => {
              const b = getBand(aqi);
              return (
                <div key={c.id} className="rounded-2xl border bg-white p-4 transition-transform duration-200 hover:-translate-y-1" style={{ borderColor: b.border }}>
                  <p className="text-sm font-semibold text-emerald-950">{c.name}</p>
                  <p className="mt-1 font-display text-3xl font-extrabold" style={{ color: b.color }}>{aqi}</p>
                  <p className="text-xs font-medium" style={{ color: b.text }}>{b.label}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-28">
        <img src={BREATHE} alt="Person breathing fresh air outdoors" className="h-[420px] w-full rounded-3xl object-cover shadow-xl" loading="lazy" />
        <div>
          <p className="vh-eyebrow">How it works</p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-emerald-950 sm:text-4xl">From pollution data to personal action</h2>
          <ol className="mt-8 space-y-6">
            {[["Choose your location", "Pick from cities and localities across India and beyond."], ["Tell us about your health", "Age, conditions and activity make guidance personal."], ["Get clear daily guidance", "Risk, precautions, best hours outdoors and instant alerts."]].map(([t, d], i) => (
              <li key={t} className="flex gap-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-800 font-display font-bold text-white">{i + 1}</span><div><p className="font-semibold text-emerald-950">{t}</p><p className="text-sm text-slate-600">{d}</p></div></li>
            ))}
          </ol>
          <Button asChild size="lg" className="mt-10 rounded-full bg-emerald-800 px-8 hover:bg-emerald-900"><Link to="/sign-up" data-testid="how-signup-button">Create your free account</Link></Button>
        </div>
      </section>

      <footer className="border-t border-emerald-900/10 bg-[#062319] py-10 text-emerald-100/70">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <Logo light />
          <p className="max-w-xl text-xs leading-relaxed" data-testid="landing-disclaimer">The sample card above is demonstration data. Inside the app, VayuHealth shows live Open-Meteo data and falls back to clearly labelled demonstration data if a provider is unavailable. General information only, not medical advice.</p>
        </div>
      </footer>
    </div>
  );
}
