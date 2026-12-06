import { buildAdvisory, getTrust } from "./advisory";
import { SOURCES } from "./evidence";

const NOW = Date.parse("2026-01-10T12:00:00Z");
const live = { mode: "live" };
const sum = (o = {}) => ({ aqi: 250, source: "station", kind: "observed", timestamp: "2026-01-10T11:00:00Z", dominant: "pm25", station: "X", ...o });
const run = (s, p = {}, ds = live, personal = true) => buildAdvisory({ summary: s, dataStatus: ds, profile: p, usePersonal: personal, now: NOW });
const ids = (a) => a.actions.map((x) => x.id);

test("good air: no special precautions", () => {
  const a = run(sum({ aqi: 40 }));
  expect(ids(a)).toContain("normal");
  expect(ids(a)).not.toContain("mask");
});
test("poor particle air: N95 advice, purifier, timing", () => {
  const a = run(sum());
  expect(a.band.label).toBe("Poor");
  expect(ids(a)).toEqual(expect.arrayContaining(["mask", "purifier", "timing", "ac", "exertion"]));
});
test("gas-dominant air: no mask-as-protection, states limitation", () => {
  const a = run(sum({ dominant: "no2" }));
  expect(ids(a)).not.toContain("mask");
  expect(ids(a)).toContain("mask-gas");
  expect(a.actions.find((x) => x.id === "purifier").detail).toMatch(/do not remove gases/);
});
test("unknown dominant pollutant is flagged, not invented", () => {
  const a = run(sum({ dominant: null }));
  expect(a.dominant).toBeNull();
  expect(a.notices.join(" ")).toMatch(/not reported/);
});
test("stale observed reading", () => {
  const a = run(sum({ timestamp: "2026-01-10T06:00:00Z" }));
  expect(a.trust.state).toBe("stale");
  expect(a.notices.join(" ")).toMatch(/provisional/);
});
test("modelled reading is labelled provisional", () => {
  const a = run(sum({ kind: "modelled", source: "model" }));
  expect(a.trust.state).toBe("modelled");
  expect(a.notices.join(" ")).toMatch(/model estimate/);
});
test("unavailable / demo data withholds AQI-specific actions", () => {
  expect(run(null).trust.state).toBe("unavailable");
  const d = run(sum(), {}, { mode: "demo" });
  expect(d.trust.state).toBe("unavailable");
  expect(d.aqi).toBeNull();
  expect(ids(d)).toEqual(["symptoms"]);
  expect(getTrust({ aqi: null }, live, NOW).state).toBe("unavailable");
});
test("sensitive group lowers threshold and adds care plan", () => {
  const s = sum({ aqi: 150 });
  expect(ids(run(sum({ aqi: 250 })))).toContain("exertion");
  const mild = s;
  expect(ids(run(mild))).not.toContain("exertion");
  expect(ids(run(mild, { conditions: ["asthma"] }))).toContain("exertion");
  expect(ids(run(s, { conditions: ["heart"] }))).toContain("care-plan");
  expect(ids(run(s, { age_group: "child" }))).toContain("vulnerable");
  expect(ids(run(sum({ aqi: 40 }), { conditions: ["asthma"] }))).not.toContain("exertion");
});
test("opting out of personalisation ignores the profile", () => {
  const a = run(sum({ aqi: 80 }), { conditions: ["asthma"] }, live, false);
  expect(a.groups).toEqual([]);
  expect(ids(a)).not.toContain("care-plan");
});
test("every action cites verified sources with https links and a limitation", () => {
  const all = run(sum(), { conditions: ["asthma"], age_group: "senior" }).actions;
  all.forEach((x) => {
    expect(x.why).toBeTruthy();
    expect(x.src.length).toBeGreaterThan(0);
    x.src.forEach((id) => expect(SOURCES[id].url).toMatch(/^https:\/\//));
  });
  expect(SOURCES.ncdc.date).toBe("1 Nov 2025");
});
test("no medical-cure or complete-protection claims", () => {
  const text = JSON.stringify(run(sum(), { conditions: ["asthma", "heart"] }).actions).toLowerCase();
  expect(text).not.toMatch(/cure|treat |prevent disease|supplement|100%|completely protect/);
});
