import { bandIndex } from "@/data/aqi";

const GENERAL = [
  ["Enjoy outdoor activities as usual.", "Keep windows open for fresh-air ventilation."],
  ["Outdoor activity is fine for most people.", "Unusually sensitive people should keep outdoor exertion moderate."],
  ["Limit long, intense outdoor exercise.", "Keep windows closed during peak traffic hours.", "Consider a well-fitted mask on busy roads."],
  ["Reduce prolonged outdoor exertion.", "Run an air purifier indoors if you have one.", "Wear an N95/FFP2 mask outdoors."],
  ["Avoid outdoor exercise; move workouts indoors.", "Keep doors and windows shut, run a HEPA purifier.", "Wear an N95/FFP2 mask for any essential outdoor trip."],
  ["Stay indoors as much as possible.", "Seal gaps, run purifiers on high.", "Postpone outdoor plans and avoid travel in peak hours."],
];
const CHILD_ELDER = [
  ["Normal outdoor play and walks are fine."],
  ["Outdoor play is fine; watch for coughing in sensitive children."],
  ["Shorten outdoor play and avoid busy roads.", "Prefer morning or late-afternoon cleaner windows."],
  ["Keep outdoor time brief and low-intensity.", "Avoid school sports outdoors; use indoor activities."],
  ["Keep children and seniors indoors.", "Use a purifier in the room they spend most time in."],
  ["Strictly indoors. Seek medical advice early for any breathing difficulty."],
];
const RESP = [
  ["Carry your reliever inhaler as usual."],
  ["Carry your reliever inhaler; monitor for mild symptoms."],
  ["Keep your reliever inhaler within reach.", "Avoid exertion outdoors; follow your asthma action plan."],
  ["Stay indoors where possible and follow your action plan.", "Use a mask outdoors and keep medication handy."],
  ["Remain indoors with purified air.", "Contact your doctor if symptoms increase."],
  ["Remain indoors. Seek medical care promptly for wheeze, chest tightness or breathlessness."],
];
const OUTDOOR = [
  ["Great conditions for runs, cycling and sport."],
  ["Good for training; ease off if you feel throat irritation."],
  ["Reduce intensity and duration; avoid roadside routes."],
  ["Move training indoors or keep it light and short."],
  ["Skip outdoor training today."],
  ["No outdoor exercise."],
];

export const getPrecautions = (aqi, profile = {}) => {
  const i = bandIndex(aqi);
  const conds = profile.conditions || [];
  const resp = conds.some((c) => ["asthma", "copd", "allergy"].includes(c));
  const heart = conds.includes("heart");
  const kids = profile.age_group === "child" || profile.age_group === "senior";
  const athlete = profile.activity_level === "high";
  const groups = [
    { id: "general", title: "General public", icon: "Users", items: GENERAL[i], mine: false },
    { id: "children", title: "Children & older adults", icon: "Baby", items: CHILD_ELDER[i], mine: kids },
    { id: "respiratory", title: "Asthma & respiratory conditions", icon: "Stethoscope", items: [...RESP[i], ...(heart && i >= 2 ? ["Heart conditions: avoid strenuous effort and report chest discomfort."] : [])], mine: resp || heart },
    { id: "outdoor", title: "Runners & outdoor workers", icon: "Footprints", items: OUTDOOR[i], mine: athlete },
  ];
  const mineGroups = groups.filter((g) => g.mine);
  return { groups, mineGroups, personalised: mineGroups.length > 0 };
};

export const getActivityGuide = (aqi) => {
  const i = bandIndex(aqi);
  const rate = (maxOk) => (i <= maxOk ? "Safe" : i === maxOk + 1 ? "Caution" : "Avoid");
  return [
    { name: "Walking", status: rate(2) },
    { name: "Running / cycling", status: rate(1) },
    { name: "Open windows", status: rate(1) },
    { name: "Outdoor sport for kids", status: rate(1) },
    { name: "Yoga outdoors", status: rate(2) },
    { name: "Outdoor commute without mask", status: rate(1) },
  ];
};

export const SYMPTOMS = [
  { level: "Mild", items: ["Itchy or watery eyes", "Scratchy throat", "Occasional cough"] },
  { level: "Moderate", items: ["Persistent cough", "Wheezing or chest tightness", "Unusual fatigue, headache"] },
  { level: "Seek care", items: ["Breathlessness at rest", "Chest pain", "Lips turning bluish, severe wheeze"] },
];
