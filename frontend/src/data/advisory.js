import { bandIndex, getBand } from "./aqi";

const PARTICLES = ["pm25", "pm10"];
export const NAMES = { pm25: "PM2.5", pm10: "PM10", no2: "NO₂", so2: "SO₂", o3: "O₃", co: "CO" };
export const STALE_HOURS = 3;

const ageHours = (ts, now) => (ts ? (now - new Date(ts).getTime()) / 36e5 : null);

export const getTrust = (summary, dataStatus, now = Date.now()) => {
  if (!summary || summary.aqi == null || dataStatus?.mode !== "live" || !summary.source) {
    if (dataStatus?.mode === "loading") return { state: "unavailable", label: "Loading live data", note: "Loading the latest air-quality reading for your location. General guidance only until it arrives." };
    return { state: "unavailable", label: "No live reading", note: "A live or modelled reading is not available for your location right now, so AQI-specific actions are withheld. General guidance only." };
  }
  const h = ageHours(summary.timestamp, now);
  if (summary.kind === "observed" && h != null && h > STALE_HOURS) {
    return { state: "stale", label: "Stale reading", note: `The latest station reading is about ${Math.round(h)} h old (app threshold: ${STALE_HOURS} h). Conditions may have changed; treat the actions as provisional.` };
  }
  if (summary.kind === "modelled") {
    return { state: "modelled", label: "Modelled estimate", note: "This AQI is a computer-model estimate for a ~44 km grid cell, not a measurement at your spot. Local air can differ. Treat the actions as provisional." };
  }
  return { state: "observed", label: "Measured reading", note: "Measured at a monitoring station (CPCB method) and relayed via a third-party service. Not a reading taken at your exact spot." };
};

export const getGroups = (profile = {}) => {
  const c = profile.conditions || [];
  const g = [];
  if (c.some((x) => ["asthma", "copd", "allergy"].includes(x))) g.push({ id: "respiratory", label: "Asthma / respiratory condition" });
  if (c.includes("heart")) g.push({ id: "heart", label: "Heart condition" });
  if (profile.age_group === "child") g.push({ id: "child", label: "Child" });
  if (profile.age_group === "senior") g.push({ id: "senior", label: "Older adult" });
  if (profile.age_group === "pregnant") g.push({ id: "pregnant", label: "Pregnancy" });
  return g;
};

const A = (id, title, detail, why, src, extra = {}) => ({ id, title, detail, why, src, ...extra });

export const buildAdvisory = ({ summary, dataStatus, profile, usePersonal = true, windowText = null, now = Date.now() }) => {
  const trust = getTrust(summary, dataStatus, now);
  const groups = usePersonal ? getGroups(profile) : [];
  const sensitive = groups.length > 0;
  const base = { trust, groups, sensitive, notices: [], actions: [], aqi: null, band: null, dominant: null, dominantKind: null };
  const symptoms = A("symptoms", "Know when to seek medical care", "See a doctor for breathlessness, giddiness, cough, chest discomfort or pain, or red or watery eyes. Seek immediate medical advice if symptoms worsen.", "These are the symptoms the national advisory lists, whatever the AQI. VayuHealth cannot diagnose any condition.", ["ncdc"]);
  if (trust.state === "unavailable") return { ...base, actions: [symptoms] };

  const aqi = summary.aqi;
  const idx = bandIndex(aqi);
  const band = getBand(aqi);
  const dom = summary.dominant && NAMES[summary.dominant] ? summary.dominant : null;
  const kind = dom ? (PARTICLES.includes(dom) ? "particles" : "gas") : null;
  const out = { ...base, aqi, band, dominant: dom, dominantKind: kind };
  const lvl = sensitive ? idx + 1 : idx;
  const where = `AQI is ${aqi} (${band.label})`;
  const actions = [];

  if (lvl <= 2) {
    actions.push(A("normal", "Normal outdoor activity is reasonable", `No special precautions are needed for most people at this level. Watch how you feel${sensitive ? "; with your health profile you may notice symptoms sooner" : ""}.`, `${where}. The advisory's measures are aimed at poor-to-severe days.`, ["ncdc"], { limit: "Individual sensitivity varies." }));
  } else {
    const severe = idx >= 4;
    actions.push(A("exertion", severe ? "Postpone outdoor exercise and stay indoors" : "Reduce outdoor exercise or move it indoors", severe ? "Avoid strenuous outdoor activity and keep outdoor time to what is essential." : "Keep outdoor activity light and short, or do it indoors.", `${where}. The advisory asks people to reschedule outdoor activity by AQI and to remain indoors on poor-to-severe days${sensitive && idx < 3 ? "; people with underlying conditions are told to avoid strenuous activity at higher AQI" : ""}.`, ["ncdc"], { limit: sensitive && idx < 3 ? "The advisory does not define 'higher AQI'. Applying this one band earlier (from Moderate) for your profile is this app's cautious choice." : undefined }));
    actions.push(A("traffic", "Avoid busy roads, construction and demolition sites", "Choose quieter routes away from slow heavy traffic, industry, and construction or demolition dust.", `${where}${dom ? `; main pollutant is ${NAMES[dom]}` : ""}. Avoiding places with high pollution is the advisory's first measure.`, ["ncdc"]));
  }
  if (idx >= 3) {
    actions.push(A("timing", "Choose safer timing outdoors", `Avoid early-morning and late-evening outdoor time and keep outside doors and windows shut then; if ventilation is needed, 12–4 pm is suggested.${windowText ? ` The forecast's lowest-pollution window is ${windowText} (modelled forecast).` : ""}`, `${where}, within the advisory's poor-to-severe days.`, ["ncdc"], { limit: "General timing from the advisory; actual hourly conditions at your spot can differ." }));
    actions.push(A("ac", "Use 'recirculate' mode in AC and cars", "Keep air conditioners in buildings and vehicles on recirculate to limit outside air.", `${where} (above 200 on the advisory).`, ["ncdc"]));
  }
  if (idx >= 3 && kind !== "gas") {
    actions.push(A("mask", "Wear a close-fitted N95/N99 mask if you go out", "Fit it snugly over mouth and nose, replace as instructed, and keep exposure short. Paper masks, cloth and scarves are not effective.", `${where} and ${dom ? `the main pollutant is ${NAMES[dom]}, a particle` : "the main pollutant is not reported, but AQI at this level is usually driven by particles"}. N95-class respirators are designed to reduce particle exposure.`, ["ncdc", "niosh"], { limit: "Masks are optional, mainly help for short exposures, and do not give complete protection.", tag: "Optional" }));
  } else if (idx < 3 && kind !== "gas") {
    actions.push(A("mask-no", "A mask is not routinely needed at this level", "The advisory suggests considering a close-fitted N95/N99 only on poor-to-severe days (AQI above 200).", `${where}, below that threshold.`, ["ncdc"], { limit: "People with lung or heart conditions should follow their doctor's advice on masks." }));
  }
  if (idx >= 2 && kind === "gas") {
    actions.push(A("mask-gas", `A mask will not help much against ${NAMES[dom]}`, "N95-type masks filter particles, not gases. Rely on avoiding exposure: stay indoors, stay off busy roads and avoid strenuous activity.", `The main pollutant right now is ${NAMES[dom]}, a gas.`, ["niosh", "ncdc"], { limit: "Gas protection needs specialised respirators; none are recommended here for the public.", tag: "Limitation" }));
  }
  if (idx >= 3) {
    actions.push(A("purifier", "Use an air purifier in the room you use most", kind === "gas" ? "A particle (HEPA) purifier does not remove gases, so benefit against this pollutant is limited. Avoid purifiers that generate ozone." : "A HEPA purifier may help on poor-to-severe days. Follow the maker's guidance, replace filters, and avoid purifiers that generate ozone.", `${where}. ${kind === "gas" ? `${NAMES[dom]} is a gas and air cleaners are generally designed for particles or gases.` : "Air cleaners can reduce indoor particles."}`, ["ncdc", "epa"], { limit: "Benefit depends on room size, filter type and condition.", tag: "Optional" }));
  } else if (idx === 2) {
    actions.push(A("indoor", "Keep indoor air clean", "Wet-mop instead of sweeping, use a HEPA vacuum if you vacuum, and avoid incense, mosquito coils, room fresheners, firecrackers, and burning wood or waste.", `${where}; indoor smoke and dust add to what comes in from outside. A purifier is advised from poor days (AQI above 200).`, ["ncdc"]));
  }
  if (idx >= 3) {
    actions.push(A("indoor", "Keep indoor air clean", "Wet-mop instead of sweeping, use a HEPA vacuum if you vacuum, and avoid incense, mosquito coils, room fresheners, firecrackers, and burning wood or waste.", `${where}; indoor smoke and dust add to what comes in from outside.`, ["ncdc"]));
  }
  if (groups.some((g) => ["respiratory", "heart"].includes(g.id))) {
    actions.push(A("care-plan", "Follow your doctor's care plan", "Watch for symptoms and follow your doctor's instructions. Keep any medicines already prescribed to you within reach, and seek medical advice early if symptoms worsen.", "Your profile has a respiratory or heart condition; the advisory adds these steps for people with chronic lung or cardiovascular problems.", ["ncdc"], { limit: "General information, not medical advice. Your clinician's instructions come first.", tag: "For you" }));
  }
  if (groups.some((g) => ["child", "senior", "pregnant"].includes(g.id)) && idx >= 2) {
    actions.push(A("vulnerable", "Take extra care on higher-AQI days", "Children, older adults and pregnant women are at the highest risk; keep time outdoors short and prefer indoor activity.", "Your profile matches a vulnerable group named in the advisory.", ["ncdc", "who"], { limit: "Sources identify these groups as more vulnerable but set no AQI cut-offs for them.", tag: "For you" }));
  }
  actions.push(symptoms);
  if (trust.state !== "observed") out.notices.push(trust.note);
  if (!dom) out.notices.push("The main pollutant is not reported for this reading, so pollutant-specific advice (masks, purifiers) is kept general.");
  return { ...out, actions };
};
