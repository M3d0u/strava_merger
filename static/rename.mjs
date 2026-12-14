import { discipline } from "./matching.mjs";

const labels = {
  EF: "Endurance fondamentale",
  "EF + Lignes": "Endurance + lignes droites",
  "EF très facile": "Footing très facile",
  "EF Récupération": "Footing de récupération",
  SL: "Sortie longue",
  "SL très facile": "Sortie longue très facile",
  "SL Spécifique": "Sortie longue spécifique",
  SEUIL: "Seuil",
  FRAC: "Fractionné",
  AS42: "Allure marathon",
  "10K TEST": "Test 10 km",
  "SEMI TEST": "Semi-marathon test",
  MARATHON: "Marathon",
};

function emojis(name) {
  // Segment whole graphemes so modifiers, flags and ZWJ sequences survive.
  const segments = new Intl.Segmenter("fr", {
    granularity: "grapheme",
  }).segment(name);
  return Array.from(segments, (s) => s.segment)
    .filter((s) =>
      /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(s),
    )
    .join("");
}

export function plannedName(day, activity) {
  if (!day || !discipline(day)) return "";
  const run = discipline(day) === "Run";
  const prefix = emojis(activity.name) || (run ? "🏃‍♂️" : "🏋️‍♀️");
  const week = day.id.split("-")[0].toUpperCase();
  const raw = day.title.replace(/^(🏃|🏋️‍♀️) /u, "");
  if (!run) return prefix + " " + raw;
  const session = labels[raw] || raw.replace(/^AS42/, "Allure marathon");
  const reps = day.detail.match(/(\d+)x([\d.]+)(km|m)\b/);
  const tempo = day.detail.match(/(\d+) min continu/);
  let block = "";
  if (reps && ["FRAC", "AS42"].includes(raw))
    block = " " + reps[1] + " × " + reps[2].replace(".", ",") + " " + reps[3];
  if (tempo && raw === "SEUIL") block = " " + tempo[1] + " min";
  const distance =
    run &&
    activity.meters &&
    !["10K TEST", "SEMI TEST", "MARATHON"].includes(raw)
      ? " · " +
        (activity.meters / 1000).toLocaleString("fr-FR", {
          maximumFractionDigits: 2,
        }) +
        " km"
      : "";
  return prefix + " " + week + " · " + session + block + distance;
}

export function hasWeather(description) {
  return /-?\d+(?:[.,]\d+)?\s*°\s*[CF]\b/i.test(description);
}

export function addWeather(description, weather) {
  if (!weather || hasWeather(description) || description.includes(weather))
    return description;
  return (
    description +
    (description && !description.endsWith("\n") ? "\n" : "") +
    weather
  );
}
