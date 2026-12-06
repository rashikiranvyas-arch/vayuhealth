import { bandIndex, getBand } from "./aqi";

const PARTICLES = ["pm25", "pm10"];
const GASES = ["no2", "so2", "o3", "co"];
const NAMES = { pm25: "PM2.5", pm10: "PM10", no2: "NO₂", so2: "SO₂", o3: "O₃", co: "CO" };
export const STALE_HOURS = 3;

const ageHours = (ts, now) => (ts ? (now - new Date(ts).getTime()) / 36e5 : null);

export const getTrust = (summary, dataStatus, now = Date.now()) => {
  if (!summary || summary.aqi == null || !["live"].includes(dataStatus?.mode) || !summary.source) {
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
  return { state: "observed", label: "Observed reading", note: "Measured at a monitoring station (CPCB method) and relayed via a third-party service. Not a reading taken at your exact spot." };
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

export const buildAdvisory = ({ summary, dataStatus, profile, usePersonal = true, now = Date.now() }) => {
  const trust = getTrust(summary, dataStatus, now);
  const groups = usePersonal ? getGroups(profile) : [];
  const sensitive = groups.length > 0;
  const base = { trust, groups, sensitive, notices: [], actions: [], aqi: null, band: null, dominant: null, dominantKind: null };
  const symptoms = A("symptoms", "Know when to seek care", "Consult a doctor for breathlessness, giddiness, cough, chest discomfort or pain, or red/watery eyes.", "These are the symptoms the national advisory lists, whatever the AQI.", ["ncdc"]);
  if (trust.state === "unavailable") return { ...base, actions: [symptoms] };

  const aqi = summary.aqi;
  const idx = bandIndex(aqi);
  const band = getBand(aqi);
  const dom = summary.dominant && NAMES[summary.dominant] ? summary.dominant : null;
  const kind = dom ? (PARTICLES.includes(dom) ? "particles" : "gas") : null;
  const out = { ...base, aqi, band, dominant: dom, dominantKind: kind };
  const lvl = sensitive ? idx + 1 : idx;
  const where = `Today's AQI is ${aqi} (${band.label})`;
  const actions = [];

  if (idx <= 1) {
    actions.push(A("normal", "No special precautions needed", "Normal outdoor activity is reasonable for most people. Keep an eye on how you feel; people with lung or heart conditions may notice symptoms sooner.", `${where}. The advisory's actions are aimed at poor-to-severe days.`, ["ncdc"], { limit: "Individual sensitivity varies." }));
  }
  if (lvl >= 3) {
    actions.push(A("exertion", "Shift hard exercise indoors or to a cleaner time", "Reschedule strenuous outdoor activity; keep walks short and easy.", `${where}. The advisory asks people to reschedule outdoor activity according to AQI${sensitive ? ", and people with underlying conditions to avoid strenuous activity at higher AQI" : ""}.`, ["ncdc"], { limit: sensitive ? "The advisory does not define 'higher AQI'. Applying this one band earlier (from Moderate) for sensitive groups is this app's cautious choice." : undefined }));
    actions.push(A("traffic", "Avoid busy roads and pollution hotspots", "Choose quieter streets, away from slow heavy traffic, industry and construction sites.", `${where}. Avoiding high-pollution places is the first measure in the advisory.`, ["ncdc"]));
  }
  if (idx >= 3) {
    actions.push(A("timing", "Avoid early-morning and late-evening outdoor time", "Do not open outside doors and windows in the morning and late evening; if ventilation is needed, 12–4 pm is suggested.", `${where}, within the advisory's 'poor to severe' days.`, ["ncdc"], { limit: "Hourly local conditions may differ from this general timing." }));
    actions.push(A("ac", "Use 'recirculate' mode in AC and cars", "Keep air conditioners in buildings and vehicles on recirculate to limit outside air.", `${where} (above 200 on the advisory).`, ["ncdc"]));
  }
  if (idx >= 3 && kind !== "gas") {
    actions.push(A("mask", "If you wear a mask, make it a close-fitted N95/N99", "Fit it snugly over mouth and nose, replace as instructed, and keep exposure short. Paper masks, cloth and scarves are not effective.", `${where} and ${dom ? `the main pollutant is ${NAMES[dom]}, which is a particle` : "the main pollutant is not reported, but this AQI is usually driven by particles"}. N95-class respirators are designed to reduce particle exposure.`, ["ncdc", "niosh"], { limit: "Masks are optional, may help mainly for short exposures, and do not give complete protection.", tag: "Optional" }));
  }
  if (idx >= 2 && kind === "gas") {
    actions.push(A("mask-gas", `A mask will not help much against ${NAMES[dom]}`, "N95-type masks filter particles, not gases. Rely on avoiding exposure: stay indoors, stay off busy roads and avoid strenuous activity.", `The main pollutant right now is ${NAMES[dom]}, a gas.`, ["niosh", "ncdc"], { limit: "Gas protection needs specialised respirators; none are recommended here for the public.", tag: "Limitation" }));
  }
  if (idx >= 3) {
    actions.push(A("purifier", "Consider an air purifier in the room you use most", kind === "gas" ? "Particle (HEPA) purifiers do not remove gases, so benefit against this pollutant is limited. Avoid purifiers that generate ozone." : "May be beneficial on poor-to-severe days. Follow the maker's guidance and replace filters. Avoid purifiers that generate ozone.", `${where}. ${kind === "gas" ? `${NAMES[dom]} is a gas and air cleaners are generally designed for either particles or gases.` : "Air cleaners can cut indoor particles."}`, ["ncdc", "epa"], { limit: "Benefit depends on room size, filter type and condition.", tag: "Optional" }));
  }
  if (idx >= 2) {
    actions.push(A("indoor", "Keep indoor air clean", "Wet-mop instead of sweeping, use a HEPA vacuum if you vacuum, and avoid incense, mosquito coils, room fresheners, firecrackers, and burning wood or waste.", `${where}; indoor smoke sources add to what comes in from outside.`, ["ncdc"]));
  }
  if (groups.some((g) => ["respiratory", "heart"].includes(g.id))) {
    actions.push(A("care-plan", "Follow your doctor's care plan", "Keep any medicines already prescribed to you within reach, watch for symptoms, and seek medical advice early if they worsen.", "You told us you have a respiratory or heart condition; the advisory adds these steps for people with chronic lung or cardiovascular problems.", ["ncdc"], { limit: "This is general information, not medical advice. Your clinician's instructions come first.", tag: "For you" }));
  }
  if (groups.some((g) => ["child", "senior", "pregnant"].includes(g.id)) && idx >= 2) {
    actions.push(A("vulnerable", "Take extra care on higher-AQI days", "Children, older adults and pregnant women are at the highest risk; keep time outdoors short and prefer indoor activity.", "Your profile matches a vulnerable group named in the advisory.", ["ncdc", "who"], { limit: "Sources identify these groups as more vulnerable but set no AQI cut-offs for them.", tag: "For you" }));
  }
  actions.push(symptoms);
  if (trust.state !== "observed") out.notices.push(trust.note);
  if (!dom) out.notices.push("The main pollutant is not reported for this reading, so pollutant-specific advice (masks, purifiers) is kept general.");
  return { ...out, actions };
};
