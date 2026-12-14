import {
  targetPaces,
  upperSessions,
  downloadICSFile,
  generateICSContent,
  estimateDurationMinutes,
} from "./calendar.mjs";
import {
  matchDays,
  discipline,
  dayGap,
  compatible,
  targetKm,
} from "./matching.mjs";

export function createPlan({
  edit,
  $,
  api,
  esc,
  num,
  km,
  duration,
  sum,
  icon,
  openDialog,
  modal,
  content,
  render,
  notify,
  localDate,
}) {
  let weeks = [],
    days = [],
    activities = [],
    links = new Map(),
    index = 0,
    original,
    custom,
    historyLoaded = false,
    loading = null,
    storageKey,
    isDemo;
  const today = () => new Date().toLocaleDateString("sv-SE");
  const title = (d) => esc(d.title.replace(/^(🏃|🏋️‍♀️) /u, ""));
  const date = (d) =>
    new Date(d.iso_date + "T12:00").toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "short",
    });
  const currentIndex = () =>
    Math.max(
      0,
      weeks.findLastIndex((w) => w.days[0].iso_date <= today()),
    );
  const linked = (d) => links.get(d.id)?.activity;
  const owner = (id) => days.find((d) => linked(d)?.id === id);
  function rebuild() {
    weeks = original.map((w) => ({
      ...w,
      days: w.days.map((d) => {
        const source = w.days.find((x) => x.id === custom.order[d.id]) || d;
        return {
          ...d,
          title: source.title,
          detail: source.detail,
          duration: source.duration,
        };
      }),
    }));
    days = weeks.flatMap((w) => w.days);
  }
  async function init(demo) {
    isDemo = demo;
    storageKey = "marathon-2027-" + (demo ? "demo" : "strava");
    try {
      original = (await api("plan")).weeks;
      custom = JSON.parse(localStorage.getItem(storageKey)) || {
        order: {},
        choices: {},
      };
      rebuild();
      index = currentIndex();
      $("#paces div").innerHTML = targetPaces
        .map(
          (p) => `<div><span>${esc(p.type)}</span><b>${esc(p.pace)}</b></div>`,
        )
        .join("");

      for (const phase of new Set(weeks.map((w) => w.phase)))
        $("#phase").add(new Option(phase, phase));
      $("#schedule").hidden = false;
      draw();
    } catch (e) {
      $("#planStatus").textContent = e.message;
    }
  }
  function update(list) {
    activities = list;
    links = matchDays(days, activities, custom.choices);
    draw();
    render();
  }
  function recent(list) {
    if (!weeks.length || (!$("#plan").hidden && (loading || historyLoaded)))
      return;
    historyLoaded = false;
    update(list);
    if (!$("#plan").hidden) sync();
    return true;
  }
  async function sync() {
    if (!weeks.length || loading) return loading;
    $("#planStatus").textContent = "Synchronisation avec Strava…";
    $("#syncPlan").disabled = true;
    loading = api("plan-history")
      .then((data) => {
        historyLoaded = true;
        update(data.items);
        $("#planStatus").textContent = "";
      })
      .catch(
        (e) =>
          ($("#planStatus").textContent = e.message + " Historique incomplet."),
      )
      .finally(() => {
        $("#syncPlan").disabled = false;
        loading = null;
      });
    return loading;
  }
  function show(weekIndex = index) {
    if (!weeks.length) return;
    index = weekIndex;
    draw();
    if (!historyLoaded) sync();
  }
  function persist() {
    localStorage.setItem(storageKey, JSON.stringify(custom));
    rebuild();
    update(activities);
  }
  function badge(id) {
    const d = owner(id);
    return d
      ? `<button class="linked" data-week="${d.id}">✓ S${d.id.slice(1).split("-")[0]} · ${title(d)}</button>`
      : "";
  }
  function pace(a) {
    if (!a.meters || !a.seconds) return "";
    const seconds = Math.round((a.seconds * 1000) / a.meters);
    return (
      Math.floor(seconds / 60) +
      "′" +
      String(seconds % 60).padStart(2, "0") +
      "″/km"
    );
  }
  const actual = (a) =>
    [a.meters ? km(a.meters) : "", duration(a.seconds), pace(a)]
      .filter(Boolean)
      .join(" · ");
  function difference(day, a) {
    const distance = targetKm(day);
    const delta = distance
      ? Math.round((a.meters / 1000 - distance) * 100) / 100
      : Math.round(a.seconds / 60 - estimateDurationMinutes(day.duration));
    return (delta > 0 ? "+" : "") + num(delta, 2) + (distance ? " km" : " min");
  }
  function status(day) {
    const result = links.get(day.id);
    if (result?.activity)
      return `<span class="done">✓ ${result.manual ? "Associée" : "Auto"} · ${difference(day, result.activity)}</span>`;
    if (result?.review || result?.missing)
      return '<span class="review">À vérifier</span>';
    if (result?.ignored) return "Non associée";
    if (!discipline(day)) return "";
    if (day.iso_date >= today())
      return day.iso_date === today() ? "Aujourd’hui" : "À venir";
    return historyLoaded ? "Sans activité" : "En attente";
  }
  function draw() {
    const w = weeks[index],
      race = days.at(-1),
      remaining = (Date.parse(race.iso_date) - Date.parse(today())) / 86400000;
    const current = weeks[currentIndex()],
      now = days.find((d) => d.iso_date === today());
    const strip = $("#planStrip");
    strip.hidden = !now;
    if (now) {
      strip.innerHTML = `<span class="tile">${icon(discipline(now) || "other")}</span><span>Marathon · S${current.num} <b>Aujourd’hui · ${title(now)} ${now.duration ? " · " + esc(now.duration) : ""}</b></span><span>${current.days.filter(linked).length}/${current.days.filter(discipline).length} séances associées</span><strong>Voir le plan →</strong>`;
    }
    const trainings = days.filter(discipline);
    const count = trainings.filter(linked).length;
    const due = trainings.filter((d) => d.iso_date <= today());
    const pct = due.length
      ? Math.round((100 * due.filter(linked).length) / due.length)
      : 0;
    $("#race").innerHTML =
      `<div><span>4 avril 2027 · ${remaining > 0 ? "J−" + remaining : remaining === 0 ? "Jour J" : "Course passée"}</span><h2>Marathon en moins de 3 h</h2><p>42,195 km · Allure cible 4′14″/km</p></div>
 <div><b>${count} / ${trainings.length}</b><span>Séances associées au plan</span><div class="meter"><i style="width:${(100 * count) / trainings.length}%"></i></div></div>
 <div><b>${historyLoaded && due.length ? pct + " %" : "—"}</b><span>Taux de rapprochement à ce jour</span></div>`;
    $("#phase").value = w.phase;
    const select = $("#week");
    select.length = 0;
    weeks.forEach((week, i) =>
      select.add(
        new Option(
          "S" +
            week.num +
            " · " +
            date(week.days[0]) +
            " – " +
            date(week.days.at(-1)),
          i,
        ),
      ),
    );
    select.value = index;
    $("#prev").disabled = !index;
    $("#next").disabled = index === weeks.length - 1;
    const runs = activities.filter(
      (a) =>
        compatible({ title: "Course" }, a) &&
        a.date.slice(0, 10) >= w.days[0].iso_date &&
        a.date.slice(0, 10) <= w.days.at(-1).iso_date,
    );
    const extras = runs.filter((a) => !owner(a.id));
    const mileage = sum(
      runs.filter((a) => !owner(a.id)?.title.includes("MARATHON")),
      "meters",
    );
    $("#timeline").innerHTML =
      `<div class="weekHead flex"><div><h2>Semaine ${w.num} <span> / ${weeks.length}</span></h2><p>${esc(w.note)} · ${w.days.filter(linked).length}/${w.days.filter(discipline).length} séances associées</p></div>
 <div><b>${km(mileage)} courus</b><p>Objectif · ${esc(w.total.split(": ")[1])}</p></div></div>
 <div class="planLabels"><span>Jour</span><span>Séance prévue</span><span>Activité Strava</span></div>
 ${w.days
   .map((day) => {
     const a = linked(day),
       kind = discipline(day);
     return `<button class="session ${day.iso_date === today() ? "today" : ""}" draggable="true" data-day="${day.id}">
 <span>${day.day_name}<small>${date(day)}</small></span>
 <span class="planned"><span class="tile ${kind || "rest"}">${kind ? icon(kind) : "—"}</span><span>${title(day)} <em>${esc(day.duration)}</em><small>${esc(day.detail)}</small></span></span>
 <span class="result">${a ? `<b>${esc(a.name)}</b><small>${actual(a)}${dayGap(day, a) ? " · " + localDate(a) : ""}</small>` : ""}${status(day)}</span><span class="chevron">›</span></button>`;
   })
   .join("")}
 ${extras.length ? `<div class="extras"><b>Sorties sans séance associée</b>${extras.map((a) => `<p>${localDate(a)} · ${esc(a.name)} · ${actual(a)}</p>`).join("")}</div>` : ""}`;
  }
  function swap(first, second) {
    if (first === second) return;
    const order = custom.order;
    [order[first], order[second]] = [
      order[second] || second,
      order[first] || first,
    ];
    delete custom.choices[first];
    delete custom.choices[second];
    persist();
    notify("Séances échangées et rapprochements recalculés.");
  }
  function details(day) {
    openDialog(title(day));
    const kind = discipline(day),
      a = linked(day);
    const nearby = activities
      .filter((x) => compatible(day, x) && Math.abs(dayGap(day, x)) <= 3)
      .sort((a, b) => Math.abs(dayGap(day, a)) - Math.abs(dayGap(day, b)));
    const upper = day.title.match(/Upper ([AB])/);
    content.innerHTML = `<p>${day.day_name} ${date(day)} · ${esc(day.duration)}<br>${esc(day.detail)}</p>
 ${upper ? `<details><summary>Exercices</summary>${upperSessions[upper[1]].exercises.map((s, i) => `<p>${esc(day.title.includes("léger") ? s.replace(/— \d ×/, `— ${i < 3 ? 2 : 1} ×`) : s)}</p>`).join("")}</details>` : ""}
 ${
   kind
     ? `<p>${a ? `<b>${esc(a.name)}</b><br>${actual(a)} · ${difference(day, a)} ${!isDemo ? `<a href="https://www.strava.com/activities/${a.id}" target="_blank" rel="noopener">Strava ↗</a>` : ""}` : status(day)}</p>
 ${a ? '<button id="renamePlanned">Renommer avec le plan</button>' : ""}
 <label>Rapprochement Strava · ± 3 jours<select id="choice"><option value="auto">Automatique</option><option value="none">Ne rien associer</option>
 ${nearby
   .map((x) => {
     const other = owner(x.id);
     return `<option value="${x.id}">${localDate(x)} · ${esc(x.name)} · ${actual(x)}${other && other !== day ? " (déjà liée au " + date(other) + ")" : ""}</option>`;
   })
   .join("")}</select></label><p id="moveWarning"></p>`
     : ""
 }
 <label>Échanger avec<select id="move">${weeks[index].days.map((d) => `<option value="${d.id}" ${d.id === day.id ? "selected" : ""}>${d.day_name} · ${title(d)}</option>`).join("")}</select></label>
 <div class="flex">${kind ? '<button id="ics">Exporter en ICS</button>' : ""}<button class="primary" id="savePlan">Enregistrer</button></div>`;
    const choice = $("#choice");
    if (kind) {
      choice.value = Object.hasOwn(custom.choices, day.id)
        ? custom.choices[day.id] || "none"
        : "auto";
      if (!choice.value) choice.value = "none";
      $("#ics").onclick = () =>
        downloadICSFile(day.id + ".ics", generateICSContent([day]));
    }
    if (a) {
      const rename = $("#renamePlanned");
      rename.onclick = () => edit(a);
      choice.onchange = () => {
        rename.hidden = true;
      };
    }
    $("#move").onchange = () => {
      if (a) $("#renamePlanned").hidden = true;
      if (!choice) return;
      choice.disabled = $("#move").value !== day.id;
      $("#moveWarning").textContent = choice.disabled
        ? "Les deux rapprochements seront recalculés."
        : "";
    };
    $("#savePlan").onclick = () => {
      const to = $("#move").value;
      if (to !== day.id) swap(day.id, to);
      else if (kind) {
        if (choice.value === "auto") delete custom.choices[day.id];
        else {
          const id = Number(choice.value) || null;
          const other = id && owner(id);
          if (other && other.id !== day.id) delete custom.choices[other.id];
          custom.choices[day.id] = id;
        }
        persist();
      }
      modal.close();
    };
  }
  $("#timeline").onclick = (e) => {
    const id = e.target.closest("[data-day]")?.dataset.day;
    if (id) details(days.find((d) => d.id === id));
  };
  let dragged;
  $("#timeline").ondragstart = (e) =>
    (dragged = e.target.closest("[data-day]")?.dataset.day);
  $("#timeline").ondragend = () => (dragged = null);
  $("#timeline").ondragover = (e) => e.preventDefault();
  $("#timeline").ondrop = (e) => {
    e.preventDefault();
    const to = e.target.closest("[data-day]")?.dataset.day;
    if (dragged && to) swap(dragged, to);
    dragged = null;
  };
  $("#export").onclick = () => {
    openDialog("Exporter en ICS");
    content.innerHTML =
      '<p>Les horaires suivent le fuseau Europe/Paris.</p><div class="flex"><button id="oneWeek">Cette semaine</button><button id="allWeeks">Plan complet</button></div>';
    $("#oneWeek").onclick = () =>
      downloadICSFile(
        "semaine-" + (index + 1) + ".ics",
        generateICSContent(weeks[index].days),
      );
    $("#allWeeks").onclick = () =>
      downloadICSFile("marathon.ics", generateICSContent(days));
  };
  $("#prev").onclick = () => show(index - 1);
  $("#next").onclick = () => show(index + 1);
  $("#current").onclick = () => show(currentIndex());
  $("#week").onchange = (e) => show(Number(e.target.value));
  $("#phase").onchange = (e) =>
    show(
      Math.max(
        0,
        weeks.findIndex((w) => w.phase === e.target.value),
      ),
    );
  $("#syncPlan").onclick = sync;
  function navigate(id) {
    index = id
      ? weeks.findIndex((w) => w.days.some((d) => d.id === id))
      : currentIndex();
    $("[data-page=plan]").click();
    window.scrollTo(0, 0);
  }
  $("#planStrip").onclick = () => navigate();
  return { init, recent, show, badge, navigate, owner, sync };
}
