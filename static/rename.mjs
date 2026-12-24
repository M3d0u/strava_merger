import { discipline, isRun } from "./matching.mjs";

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
  "10K TEST": "Test",
  "SEMI TEST": "Semi-marathon test",
  MARATHON: "Marathon",
};

export function plannedName(day, activity) {
  if (isRun(activity)) {
    if (!day || discipline(day) !== "Run") return "🏃‍♂️";
    const raw = day.title.replace(/^🏃/u, "").trim();
    const session = labels[raw] || raw.replace(/^AS42/, "Allure marathon");
    return session ? "🏃‍♂️ " + session : "🏃‍♂️";
  }
  if (day && discipline(day) === "WeightTraining")
    return activity.suggestion || day.title;
  return "";
}

export function addWeather(description, weather) {
  return weather?.trim() || description;
}
