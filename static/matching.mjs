import { estimateDurationMinutes } from "./calendar.mjs";

export function discipline(day) {
  if (day.title.startsWith("Repos")) return null;
  return day.title.includes("Upper") ? "WeightTraining" : "Run";
}
export function isRun(a) {
  return [a.type, a.sport].some((s) =>
    ["Run", "TrailRun", "VirtualRun"].includes(s),
  );
}
export function compatible(day, a) {
  const kind = discipline(day);
  if (!kind) return false;
  return kind === "Run" ? isRun(a) : a.type === kind || a.sport === kind;
}
export function targetKm(day) {
  if (day.title.includes("MARATHON")) return 42.195;
  if (day.title.includes("SEMI TEST")) return 21.0975;
  if (day.title.includes("10K TEST")) return 10;
  return Number(day.detail.match(/^(\d+)\s*km/)?.[1]) || null;
}
export function dayGap(day, a) {
  return (
    (Date.parse(a.date.slice(0, 10)) - Date.parse(day.iso_date)) / 86400000
  );
}
// A manual decision takes priority over all automatic links, even across weeks.
export function matchDays(days, activities, choices = {}) {
  const matches = new Map(),
    reserved = new Set();
  for (const day of days) {
    if (!discipline(day) || !Object.hasOwn(choices, day.id)) continue;
    const id = choices[day.id];
    const a = activities.find(
      (a) => a.id === id && compatible(day, a) && Math.abs(dayGap(day, a)) <= 3,
    );
    if (a && !reserved.has(a.id)) {
      matches.set(day.id, { activity: a, manual: true });
      reserved.add(a.id);
    } else matches.set(day.id, { missing: !!id, ignored: !id });
  }
  for (const day of days) {
    if (!discipline(day) || matches.has(day.id)) continue;
    const candidates = activities.filter(
      (a) => !reserved.has(a.id) && compatible(day, a) && dayGap(day, a) === 0,
    );
    if (candidates.length !== 1) {
      if (candidates.length) matches.set(day.id, { review: true });
      continue;
    }
    const a = candidates[0],
      distance = targetKm(day),
      mins = estimateDurationMinutes(day.duration);
    const upper = a.name.match(/upper\s*([ab])\b/i);
    const ratio = distance
      ? a.meters / (1000 * distance)
      : mins
        ? a.seconds / (60 * mins)
        : 1;
    const conflict =
      discipline(day) === "WeightTraining" &&
      upper &&
      !day.title.includes("Upper " + upper[1].toUpperCase());
    if (conflict || ratio < 0.7 || ratio > 1.3)
      matches.set(day.id, { review: true });
    else {
      matches.set(day.id, { activity: a });
      reserved.add(a.id);
    }
  }
  return matches;
}
