import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matchDays, discipline, targetKm } from "../static/matching.mjs";
import { generateICSContent } from "../static/calendar.mjs";
const days = JSON.parse(
  readFileSync(new URL("../html/plan_marathon.json", import.meta.url)),
).flatMap((w) => w.days);
const ef = days.find((d) => d.id === "s14-d3"),
  next = days.find((d) => d.id === "s14-d4");
const run = {
  id: 1,
  type: "Run",
  name: "Footing",
  date: "2026-12-16T00:15:00Z",
  start: "2026-12-15T23:15:00Z",
  meters: 9800,
  seconds: 3000,
};
test("local dates, runs and rest days", () => {
  assert.equal(matchDays(days, [run]).get(ef.id).activity, run);
  assert.equal(matchDays(days, [{ ...run, type: "Ride" }]).size, 0);
  assert.equal(matchDays(days, [{ ...run, date: "2026-12-19" }]).size, 0);
  assert.equal(
    matchDays(days, [{ ...run, type: "TrailRun" }]).get(ef.id).activity.id,
    1,
  );
});
test("competing runs and large differences need review", () => {
  assert.ok(matchDays(days, [run, { ...run, id: 2 }]).get(ef.id).review);
  assert.ok(matchDays(days, [{ ...run, meters: 2000 }]).get(ef.id).review);
});
test("manual decisions reserve each run once and survive deleted activities", () => {
  const matches = matchDays(days, [run], { [next.id]: 1 });
  assert.equal(matches.get(next.id).activity, run);
  assert.equal(matches.has(ef.id), false);
  assert.ok(matchDays(days, [run], { [ef.id]: null }).get(ef.id).ignored);
  assert.ok(matchDays(days, [], { [ef.id]: 1 }).get(ef.id).missing);
  assert.ok(matchDays(days, [run], { "s14-d7": 1 }).get("s14-d7").missing);
});
test("Upper A and Upper B conflicts, duration fallback", () => {
  const a = {
    ...run,
    type: "WeightTraining",
    date: "2026-12-14",
    name: "Upper A",
    seconds: 4800,
  };
  assert.ok(matchDays(days, [a]).get("s14-d1").review);
  assert.equal(
    matchDays(days, [{ ...a, name: "Upper B" }]).get("s14-d1").activity.id,
    1,
  );
  const tempo = { ...run, date: "2026-12-15", meters: 2000, seconds: 2700 };
  assert.equal(targetKm(days.find((d) => d.id === "s14-d2")), null);
  assert.equal(matchDays(days, [tempo]).get("s14-d2").activity, tempo);
});
test("all 29 weeks export without rest days", () => {
  assert.equal(new Set(days.map((d) => d.iso_date)).size, 203);
  const ics = generateICSContent(days);
  assert.equal(
    ics.match(/BEGIN:VEVENT/g).length,
    days.filter(discipline).length,
  );
  assert.match(ics, /DTSTART;TZID=Europe\/Paris:20270404T080000/);
});

import { plannedName, addWeather } from "../static/rename.mjs";
test("plan names use the actual distance and preserve complex emoji", () => {
  const a = { ...run, name: "🏃🏽‍♀️ Footing 🔥" };
  assert.equal(
    plannedName(ef, a),
    "🏃🏽‍♀️🔥 S14 · Endurance fondamentale · 9,8 km",
  );
  const frac = days.find((d) => d.title.includes("FRAC"));
  assert.equal(
    plannedName(frac, { ...run, meters: 8240 }),
    "🏃‍♂️ S2 · Fractionné 6 × 400 m · 8,24 km",
  );
  assert.equal(plannedName(null, run), "");
  assert.equal(plannedName(days[0], run), "");
  assert.equal(
    plannedName(ef, { ...a, name: plannedName(ef, a) }),
    plannedName(ef, a),
  );
});
test("weather preserves notes and avoids duplicates", () => {
  const notes = "Belle sortie !\n",
    weather = "☀️ 13°C, ciel dégagé";
  assert.equal(addWeather(notes, weather), notes + weather);
  assert.equal(addWeather(notes + weather, weather), notes + weather);
  assert.equal(addWeather(notes + weather, "🌦️ 14°C, pluie"), notes + weather);
  assert.equal(addWeather(notes, ""), notes);
});

test("strength sessions keep only Upper A or B in the plan, name and export", () => {
  const strength = days.filter((day) => discipline(day) === "WeightTraining");
  assert.equal(strength.length, 50);
  for (const day of strength) {
    assert.match(day.title, /^🏋️‍♀️ Upper [AB]$/u);
    assert.equal(day.detail, "");
    assert.equal(plannedName(day, { name: "Musculation" }), day.title);
  }
  const calendar = generateICSContent(strength);
  assert.equal(calendar.match(/BEGIN:VEVENT/g).length, strength.length);
  assert.doesNotMatch(calendar, /DESCRIPTION:|renfo|léger|exercices/i);
});
