const targetPaces = [
  { code: "EF", type: "Footing facile / EF", pace: "5'10/km" },
  { code: "SL", type: "Sortie longue (facile)", pace: "5'00-5'05/km" },
  { code: "AS42", type: "Allure Marathon", pace: "4'14/km" },
  { code: "SEUIL", type: "Tempo / Seuil", pace: "3'55-4'00/km" },
  { code: "FRAC", type: "Fractionné court", pace: "3'20-3'36/km" },
  { code: "RECUP", type: "Jog récupération", pace: "~6'30/km" },
];

const upperSessions = {
  A: {
    label: "Upper A — vendredi",
    exercises: [
      "Développé incliné haltères — 3 × 6–10",
      "Tractions lestées — 3 × 5–8",
      "Tirage vertical prise neutre — 3 × 8–12",
      "Développé épaules machine — 2 × 8–12",
      "Élévations latérales — 2 × 12–20",
      "Curl poulie — 2 × 10–15",
      "Extension triceps poulie — 2 × 10–15",
    ],
  },
  B: {
    label: "Upper B — lundi",
    exercises: [
      "Tractions au poids du corps ou tirage vertical — 3 × 6–10",
      "Développé couché haltères ou machine — 3 × 6–10",
      "Tirage vertical unilatéral à la poulie haute — 3 × 8–12 par bras",
      "Pec fly — 2 × 10–15",
      "Face pull à la corde — 2 × 12–20",
      "Curl marteau — 2 × 10–15",
      "Dips — 2 × 6–10",
    ],
  },
};

const trainingStartTimes = {
  Lundi: "18:15",
  Mardi: "12:15",
  Mercredi: "12:15",
  Jeudi: "18:15",
  Vendredi: "12:15",
  Samedi: "09:30",
  Dimanche: "09:30",
};

function estimateDurationMinutes(duration) {
  if (!duration) return 0;

  const normalized = duration.replace("~", "").trim();
  const hourMatches = [...normalized.matchAll(/(\d+)h(?:(\d+))?/g)];
  if (hourMatches.length) {
    const durations = hourMatches.map(
      (match) => Number(match[1]) * 60 + Number(match[2] || 0),
    );
    return Math.round(
      durations.reduce((sum, value) => sum + value, 0) / durations.length,
    );
  }

  const minuteMatches = [
    ...normalized.matchAll(/(\d+)(?:\s*-\s*(\d+))?\s*min/g),
  ].map((match) =>
    match[2] ? (Number(match[1]) + Number(match[2])) / 2 : Number(match[1]),
  );
  if (minuteMatches.length) {
    return Math.round(
      minuteMatches.reduce((sum, value) => sum + value, 0) /
        minuteMatches.length,
    );
  }
  return 0;
}

function formatLocalDateTime(isoDate, time, minutesToAdd = 0) {
  const localDate = new Date(`${isoDate}T${time}:00Z`);
  localDate.setUTCMinutes(localDate.getUTCMinutes() + minutesToAdd);
  const pad = (value) => String(value).padStart(2, "0");
  return (
    `${localDate.getUTCFullYear()}${pad(localDate.getUTCMonth() + 1)}${pad(localDate.getUTCDate())}` +
    `T${pad(localDate.getUTCHours())}${pad(localDate.getUTCMinutes())}00`
  );
}

function escapeICSValue(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function generateICSContent(events) {
  let ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Plan Marathon Sub-3h//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:🏋️‍♀️ Sport",
    "X-WR-TIMEZONE:Europe/Paris",
    "BEGIN:VTIMEZONE",
    "TZID:Europe/Paris",
    "X-LIC-LOCATION:Europe/Paris",
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0200",
    "TZNAME:CEST",
    "DTSTART:19700329T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
    "END:DAYLIGHT",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0100",
    "TZNAME:CET",
    "DTSTART:19701025T030000",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];

  events.forEach((evt) => {
    if (!evt.title || evt.title === "Repos" || evt.title === "Repos complet")
      return;

    const startTime = evt.title.includes("MARATHON")
      ? "08:00"
      : trainingStartTimes[evt.day_name];
    const durationMinutes = estimateDurationMinutes(evt.duration);
    if (!startTime || !durationMinutes) return;

    const startDateTime = formatLocalDateTime(evt.iso_date, startTime);
    const endDateTime = formatLocalDateTime(
      evt.iso_date,
      startTime,
      durationMinutes,
    );
    const uid = `marathon-sub3h-${evt.id}-${startDateTime}@plan.com`;
    let description =
      `${evt.detail || ""}${evt.duration ? ` (${evt.duration})` : ""}`.trim();
    const upperKey = evt.title.match(/Upper ([AB])/);
    if (upperKey) {
      const isLight = evt.title.includes("léger");
      const exercises = upperSessions[upperKey[1]].exercises.map(
        (exercise, index) =>
          isLight
            ? exercise.replace(/— \d ×/, `— ${index < 3 ? 2 : 1} ×`)
            : exercise,
      );
      description += `\n${exercises.join("\n")}`;
      description += "\n1–3 répétitions en réserve ; pas d’échec.";
    }

    ics.push("BEGIN:VEVENT");
    ics.push(`UID:${uid}`);
    ics.push(
      `DTSTAMP:${new Date()
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}/, "")}`,
    );
    ics.push(`DTSTART;TZID=Europe/Paris:${startDateTime}`);
    ics.push(`DTEND;TZID=Europe/Paris:${endDateTime}`);
    ics.push(`SUMMARY:${escapeICSValue(`${evt.title}`)}`);
    ics.push(`DESCRIPTION:${escapeICSValue(description)}`);
    ics.push("STATUS:CONFIRMED");
    ics.push("END:VEVENT");
  });

  ics.push("END:VCALENDAR");
  return ics.join("\r\n");
}

function downloadICSFile(filename, content) {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export {
  targetPaces,
  upperSessions,
  estimateDurationMinutes,
  downloadICSFile,
  generateICSContent,
};
