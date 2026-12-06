import { buildAdvisory, getTrust } from "./advisory";
import { SOURCES } from "./evidence";

const NOW = Date.parse("2026-01-10T12:00:00Z");
const live = { mode: "live" };
const sum = (o = {}) => ({ aqi: 250, source: "station", kind: "observed", timestamp: "2026-01-10T11:00:00Z", dominant: "pm25", station: "X", ...o });
const run = (s, p = {}, ds = live, personal = true) => buildAdvisory({ summary: s, dataStatus: ds, profile: p, usePersonal: personal, now: NOW });
const ids = (a) => a.actions.map((x) => x.id);

test("Good AQI: normal activity, no mask/exercise restriction", () => {
  const a = run(sum({ aqi: 40 }));
  expect(a.band.label).toBe("Good");
  expect(ids(a)).toEqual(expect.arrayContaining(["normal", "mask-no", "symptoms"]));
  expect(ids(a)).not.toEqual(expect.arrayContaining(["exertion"]));
});
test("Moderate AQI: general user keeps normal activity, no N95 advice", () => {
  const a = run(sum({ aqi: 150 }));
  expect(a.band.label).toBe("Moderate");
  expect(ids(a)).toEqual(expect.arrayContaining(["normal", "mask-no", "indoor"]));
  expect(ids(run(sum({ aqi: 150, dominant: "o3" })))).toEqual(expect.arrayContaining(["normal", "mask-no"]));
  expect(ids(run(sum({ aqi: 150, dominant: "o3" })))).not.toContain("mask-gas");
  expect(ids(a)).not.toContain("mask");
});
test("Moderate AQI with asthma: reduce exercise", () => {
  expect(ids(run(sum({ aqi: 150 }), { conditions: ["asthma"] }))).toEqual(expect.arrayContaining(["exertion", "care-plan"]));
});
test("Poor AQI (particles): reduce exercise, N95, purifier, timing, AC", () => {
  const a = run(sum());
  expect(a.band.label).toBe("Poor");
  expect(ids(a)).toEqual(expect.arrayContaining(["exertion", "mask", "purifier", "timing", "ac", "traffic"]));
  expect(a.actions.find((x) => x.id === "exertion").title).toMatch(/Reduce/);
});
test("Severe AQI: postpone exercise and stay indoors", () => {
  const a = run(sum({ aqi: 450 }));
  expect(a.band.label).toBe("Severe");
  expect(a.actions.find((x) => x.id === "exertion").title).toMatch(/Postpone/);
});
test("advice differs by dominant pollutant", () => {
  const p = run(sum({ dominant: "pm10" }));
  const g = run(sum({ dominant: "no2" }));
  expect(ids(p)).toContain("mask");
  expect(ids(g)).not.toContain("mask");
  expect(ids(g)).toContain("mask-gas");
  expect(g.actions.find((x) => x.id === "purifier").detail).toMatch(/does not remove gases/);
});
test("unknown dominant pollutant is flagged", () => {
  const a = run(sum({ dominant: null }));
  expect(a.dominant).toBeNull();
  expect(a.notices.join(" ")).toMatch(/not reported/);
});
test("forecast window appears in timing advice", () => {
  const a = buildAdvisory({ summary: sum(), dataStatus: live, profile: {}, windowText: "Tomorrow 2 PM – 4 PM", now: NOW });
  expect(a.actions.find((x) => x.id === "timing").detail).toMatch(/Tomorrow 2 PM/);
});
test("stale and modelled are disclosed", () => {
  expect(run(sum({ timestamp: "2026-01-10T06:00:00Z" })).trust.state).toBe("stale");
  const m = run(sum({ kind: "modelled", source: "model" }));
  expect(m.trust.state).toBe("modelled");
  expect(m.notices.join(" ")).toMatch(/model estimate/);
  expect(run(sum()).trust.state).toBe("observed");
});
test("unavailable / demo / loading withholds AQI-specific actions", () => {
  expect(ids(run(null))).toEqual(["symptoms"]);
  const d = run(sum(), {}, { mode: "demo" });
  expect(d.aqi).toBeNull();
  expect(ids(d)).toEqual(["symptoms"]);
  expect(getTrust(sum(), { mode: "loading" }, NOW).label).toBe("Loading live data");
});
test("groups: child/senior/heart add care; opt-out ignores profile", () => {
  expect(ids(run(sum({ aqi: 150 }), { age_group: "child" }))).toContain("vulnerable");
  expect(ids(run(sum(), { conditions: ["heart"] }))).toContain("care-plan");
  const off = run(sum({ aqi: 150 }), { conditions: ["asthma"] }, live, false);
  expect(off.groups).toEqual([]);
  expect(ids(off)).not.toContain("care-plan");
});
test("every action has what/why, https sources and no unsafe claims", () => {
  const all = [450, 250, 150, 40].flatMap((aqi) => run(sum({ aqi }), { conditions: ["asthma", "heart"], age_group: "senior" }).actions);
  all.forEach((x) => {
    expect(x.title && x.detail && x.why).toBeTruthy();
    expect(x.src.length).toBeGreaterThan(0);
    x.src.forEach((id) => expect(SOURCES[id].url).toMatch(/^https:\/\//));
  });
  expect(JSON.stringify(all).toLowerCase()).not.toMatch(/cure|supplement|100%|completely protect|you have /);
});
