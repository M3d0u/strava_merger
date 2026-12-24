import { plannedName, addWeather } from "./rename.mjs";
import { createPlan } from "./plan.mjs";
const $ = (s) => document.querySelector(s);
const paths = {
  refresh: "M20 5v6h-6 M20 11a8 8 0 1 0-2 7",
  logout: "M9 4H4v16h5 M9 12h12m-5-5 5 5-5 5",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  close: "M6 6l12 12M6 18 18 6",
  merge: "M5 20v-3c0-5 7-3 7-9V3m-4 4 4-4 4 4M19 20v-3c0-4-3-3-4-5",
  edit: "M15 5l4 4M4 20l5-1L21 7l-4-4L5 15z",
  external: "M14 4h6v6M20 4 10 14M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  Ride: "M9 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0M23 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0M13 18v-5l-4-3 4-4 3 3h4M16 3a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  Run: "M17 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0M5 10l3-3 5 1 3 4h4M13 8l-3 6 5 2 2 6M9 17l-2 3H2",
  WeightTraining: "M3 10v4m3-7v10M21 10v4m-3-7v10M6 12h12",
  other: "M2 12h5l3-8 4 16 3-8h5",
};
const icon = (k) =>
  `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k] || paths.other}"/></svg>`;
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)));
const esc = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const labels = {
  Ride: "Vélo",
  Run: "Course à pied",
  Walk: "Marche",
  Hike: "Randonnée",
  Swim: "Natation",
  WeightTraining: "Musculation",
  EBikeRide: "Vélo électrique",
  TrailRun: "Trail",
  GravelRide: "Gravel",
  VirtualRide: "Vélo virtuel",
  Workout: "Entraînement",
};
const sportName = (s) => esc(labels[s] || s);
const num = (n, d = 1) =>
  n.toLocaleString("fr-FR", { maximumFractionDigits: d });
const km = (n) => num(n / 1000, 2) + " km";
const duration = (s) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
const sum = (list, field) => list.reduce((v, a) => v + a[field], 0);
const localDate = (a) =>
  new Date(a.date.slice(0, 19)).toLocaleString("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const selected = new Set();
let items = [],
  groups = [],
  demo = false,
  timer,
  revision = 0;
const modal = $("#modal"),
  content = $("#content");
function notify(message) {
  clearTimeout(timer);
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  timer = setTimeout(() => ($("#toast").hidden = true), 5000);
}
async function api(path, body) {
  const res = await fetch(
    "/api/" + path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Helper": "1" },
          body: JSON.stringify(body),
        },
  );
  if (res.status === 401) location.reload();
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Error(data.error || "Requête impossible. Réessaie plus tard.");
  return data;
}
async function busy(button, action) {
  button.disabled = true;
  const error = modal.open
    ? $("#modal .error")
    : !$("#login").hidden
      ? $("#login .error")
      : null;
  if (error) error.textContent = "";
  try {
    await action();
  } catch (e) {
    if (error) error.textContent = e.message;
    else notify(e.message);
  } finally {
    button.disabled = false;
  }
}
function stats() {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    const list = items.filter(
      (a) => a.date.slice(0, 10) === d.toLocaleDateString("sv-SE"),
    );
    return { d, list, m: sum(list, "meters") };
  });
  const week = days.flatMap((day) => day.list);
  const peak = Math.max(1, ...days.map((day) => day.m));
  const mins = Math.round(sum(week, "seconds") / 60);
  const totals = [
    ["Distance", num(sum(week, "meters") / 1000) + " <small>km</small>"],
    [
      "Durée",
      Math.floor(mins / 60) +
        "<small> h </small>" +
        String(mins % 60).padStart(2, "0"),
    ],
    ["Dénivelé +", num(sum(week, "climb"), 0) + " <small>m</small>"],
    ["Activités", week.length],
  ];
  const date = (d) =>
    d.toLocaleDateString("fr-FR", { month: "short", day: "numeric" });
  $("#stats").innerHTML =
    `<div><h2>7 derniers jours <span>${date(days[0].d)} – ${date(days[6].d)}</span></h2>
 <div class="totals">${totals.map(([key, v]) => `<div><span>${key}</span><b>${v}</b></div>`).join("")}</div></div>
 <div class="bars" aria-label="Distance par jour">${days.map(({ d, m }) => `<div title="${date(d)} · ${km(m)}"><i style="height:${2 + (76 * m) / peak}px"></i>${d.toLocaleDateString("fr-FR", { weekday: "short" })}</div>`).join("")}</div>`;
}
const byId = (id) => items.find((a) => a.id === Number(id));
function render() {
  const filter = $("#query").value.toLocaleLowerCase().trim(),
    sport = $("#sport").value;
  const list = items.filter(
    (a) =>
      (!sport || a.sport === sport) &&
      a.name.toLocaleLowerCase().includes(filter),
  );
  $("#count").textContent = list.length;
  $("#empty").hidden = !!list.length;
  $("#empty").textContent = "Aucune activité trouvée.";
  $("#rows").innerHTML = list
    .map(
      (a) => `<tr>
 <td><input type="checkbox" value="${a.id}" aria-label="Sélectionner ${esc(a.name)}" ${selected.has(a.id) ? "checked" : ""}></td>
 <td><div class="activity"><span class="tile ${esc(a.type)}">${icon(a.type === "EBikeRide" ? "Ride" : a.type)}</span>
 <div><button data-edit="${a.id}">${esc(a.name)}</button><p>${sportName(a.sport)} ${a.suggestion && !plan.owner(a.id) ? "<small>· " + esc(a.suggestion) + "</small>" : ""}</p>${plan.badge(a.id)}<span class="mobile">${localDate(a)}</span></div></div></td>
 <td>${localDate(a)}</td><td>${a.meters ? km(a.meters) : "—"}<span class="mobile">${duration(a.seconds)}</span></td><td>${duration(a.seconds)}</td><td>${num(a.climb, 0)} m</td>
 <td><button title="Télécharger le GPX" aria-label="Télécharger le GPX" data-download="${a.id}">${icon("download")}</button><button title="Modifier" aria-label="Modifier" data-edit="${a.id}">${icon("edit")}</button></td></tr>`,
    )
    .join("");
  selection();
}
function selection() {
  const list = [...selected].map(byId);
  $("#selection").hidden = !list.length;
  $("#summary").textContent =
    `${list.length} sélectionnée${list.length > 1 ? "s" : ""} · ${km(sum(list, "meters"))} · ${duration(sum(list, "seconds"))}`;
  $("#merge").disabled = list.length < 2 || list.length > 12;
}
async function refresh() {
  await busy($("#refresh"), async () => {
    const data = await api("activities?limit=" + $("#limit").value);
    items = data.items;
    groups = data.groups;
    for (const id of selected) if (!byId(id)) selected.delete(id);
    const select = $("#sport"),
      old = select.value;
    select.length = 1;
    for (const s of new Set(items.map((a) => a.sport)))
      select.add(new Option(labels[s] || s, s));
    select.value = old;
    if (select.selectedIndex < 0) select.value = "";
    $("#ideas").innerHTML = groups
      .map((group, i) => {
        const list = group.map(byId);
        return `<div><span class="tile">${icon("merge")}</span><div><b>Vélotaf du ${new Date(list[0].date.slice(0, 19)).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}</b><p>${list.length} trajets à regrouper · ${km(sum(list, "meters"))} · ${duration(sum(list, "seconds"))}</p></div><button data-group="${i}">Préparer la fusion →</button></div>`;
      })
      .join("");
    stats();
    if (!plan.recent(items)) render();
  });
  if (!items.length)
    $("#empty").textContent =
      "Aucune activité chargée. Utilise Actualiser pour réessayer.";
}
function openDialog(title) {
  $("#modalTitle").textContent = title;
  $("#modal .error").textContent = "";
  content.textContent = "Chargement…";
  modal.showModal();
  return ++revision;
}
function download(token, id) {
  return "/gpx/" + token + "/" + id;
}
async function single(id) {
  const data = await api("preview", { ids: [id] });
  location.href = download(data.token, id);
}
async function edit(a) {
  const current = openDialog("Modifier l’activité");
  let detail;
  try {
    detail = await api("activity/" + a.id);
  } catch (error) {
    if (current === revision) content.textContent = error.message;
    return;
  }
  const day = plan.owner(a.id);
  const title = plannedName(day, a);
  const proposed = day && title;
  const suggestion = title || a.suggestion || (a.prefix && a.prefix + " " + a.name);
  if (current !== revision) return;
  content.innerHTML = `<form><p>${localDate(a)} · ${km(a.meters)} · ${duration(a.seconds)}</p>
 <label>Nom<input id="name" required></label>
 ${proposed ? `<div id="planName"><b>Suggestion du plan marathon</b><p></p><button type="button" id="applyName">Utiliser ce nom</button></div>` : suggestion ? '<button type="button" id="suggest"></button>' : ""}
 <label>Description<textarea id="description"></textarea></label>
 <div class="flex"><button type="button" id="weather">Ajouter la météo</button><button type="button" id="gpx">Télécharger le GPX</button></div>
 <p id="weatherStatus" role="status"></p><button id="saveActivity" class="primary">${demo ? "Simuler la modification" : "Enregistrer sur Strava"}</button></form>`;
  const name = $("#name"),
    desc = $("#description");
  name.value = a.name;
  desc.value = detail.description;
  if ($("#suggest")) {
    $("#suggest").textContent = "Suggestion · " + suggestion;
    $("#suggest").onclick = () => (name.value = suggestion);
  }
  const weatherButton = $("#weather"),
    save = $("#saveActivity"),
    status = $("#weatherStatus");
  desc.oninput = () => {
    status.textContent = "";
  };
  async function includeWeather() {
    if (save.disabled) return;
    desc.readOnly = save.disabled = weatherButton.disabled = true;
    status.textContent = "Recherche de la météo au départ…";
    try {
      const data = await api("weather/" + a.id);
      desc.value = addWeather(desc.value, data.weather);
      status.textContent = data.weather
        ? ""
        : "Météo indisponible. Tu peux enregistrer le nom seul.";
    } catch (error) {
      status.textContent = error.message + " Tu peux enregistrer le nom seul.";
    } finally {
      desc.readOnly = save.disabled = weatherButton.disabled = false;
    }
  }
  weatherButton.onclick = includeWeather;
  if (proposed) {
    $("#planName p").textContent = proposed;
    const apply = $("#applyName");
    const withWeather = !day.title.includes("Upper");
    apply.textContent = withWeather
      ? "Utiliser ce nom et ajouter la météo"
      : "Utiliser ce nom";
    apply.onclick = async () => {
      name.value = proposed;
      apply.disabled = true;
      if (withWeather) await includeWeather();
      apply.textContent = "Nom appliqué";
      name.oninput = () => {
        apply.disabled = false;
        apply.textContent = "Réappliquer le nom";
      };
    };
  }
  $("#gpx").onclick = (e) => busy(e.currentTarget, () => single(a.id));
  $("dialog form").onsubmit = (e) => {
    e.preventDefault();
    if (save.disabled) return;
    busy(save, async () => {
      await api("activity/" + a.id, {
        name: name.value,
        description: desc.value === detail.description ? null : desc.value,
      });
      modal.close();
      notify("Activité mise à jour.");
      if (!$("#plan").hidden) await plan.sync();
      await refresh();
    });
  };
}
function remember(token) {
  if (token) sessionStorage.setItem("preview", token);
  else sessionStorage.removeItem("preview");
  $("#resume").hidden = !token;
}
$("#resume").onclick = () =>
  merge([], false, sessionStorage.getItem("preview"));
async function merge(ids, commute = false, previous = null) {
  const current = openDialog("Préparer la fusion");
  content.innerHTML = "<p>Récupération des traces GPS…</p>";
  try {
    const data = previous
      ? await api("preview/" + encodeURIComponent(previous))
      : await api("preview", { ids });
    const { token, sport } = data;
    const list =
      data.items ||
      ids.map(byId).sort((a, b) => a.start.localeCompare(b.start));
    remember(token);
    if (current !== revision) return;
    const rows = list.map((a) => `
      <li>
        <div><strong>${esc(a.name)}</strong><small>${localDate(a)} · ${km(a.meters)}</small></div>
        <div class="trace-actions">
          <a href="${download(token, a.id)}" aria-label="Télécharger le GPX de ${esc(a.name)}">${icon("download")} GPX</a>
          ${demo ? "" : `<a target="_blank" rel="noopener" href="https://www.strava.com/activities/${a.id}" aria-label="Ouvrir ${esc(a.name)} sur Strava">Strava ${icon("external")}</a>`}
        </div>
      </li>`).join("");
    content.innerHTML = `<section class="merge-preview">
      <p>${sportName(sport)} · ${km(sum(list, "meters"))} · ${duration(sum(list, "seconds"))} en mouvement</p>
      <ul>${rows}</ul>
      <a href="${download(token, 0)}">${icon("download")} Télécharger le GPX fusionné</a>
      <p>Strava peut refuser les doublons. Sauvegarde tes traces avant toute suppression manuelle. L’application ne supprime rien. Les GPX ne conservent pas les photos ni les commentaires.</p>
    </section>
 <form><label>Nom de la fusion<input id="name" required></label>
 <p>${demo ? "Envoi désactivé en démo." : "La fusion inclura la météo disponible. Une demande de masquage du fil sera envoyée après création."}</p>
 <button class="primary" ${demo ? "disabled" : ""}>Confirmer l’envoi sur Strava</button></form>`;
    $("#name").value = commute
      ? "💼 Vélotaf - " +
        new Date(list[0].date.slice(0, 19)).toLocaleDateString("fr-FR")
      : "Fusion · " + list[0].name;
    $("dialog form").onsubmit = (e) => {
      e.preventDefault();
      busy(e.submitter, async () => {
        $("#close").disabled = true;
        const button = e.submitter;
        button.textContent = "Envoi en cours…";
        try {
          await api("upload/" + token, { name: $("#name").value });
          remember(null);
          selected.clear();
          modal.close();
          notify("Fusion créée sur Strava.");
          await refresh();
        } finally {
          $("#close").disabled = false;
          button.textContent = "Confirmer l’envoi sur Strava";
        }
      });
    };
  } catch (e) {
    if (previous) remember(null);
    if (current === revision) content.textContent = e.message;
  }
}
async function gear() {
  const data = await api("gear");
  $("#gearList").innerHTML = ["shoes", "bikes"]
    .map(
      (key, i) =>
        `<section class="panel"><h2>${i ? "Vélos" : "Chaussures"}</h2>${data[key].map((a) => `<p>${esc(a.name)} ${a.primary ? "· Par défaut" : ""}</p><b>${num(a.distance_km)} km</b>${i ? "" : ' / 1 000 km <progress max="1000" value="' + Number(a.distance_km) + '"></progress>'}`).join("") || "<p>Aucun équipement.</p>"}</section>`,
    )
    .join("");
}
const plan = createPlan({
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
});
async function showWorkspace() {
  $("#login").hidden = true;
  $("#workspace").hidden = false;
  remember(sessionStorage.getItem("preview"));
  $("#demo").hidden = !demo;
  $("#logout").hidden = demo;
  await plan.init(demo);
  $(
    location.hash === "#plan" ? "[data-page=plan]" : "[data-page=home]",
  ).click();
  refresh();
}
document.querySelectorAll("nav button").forEach(
  (button) =>
    (button.onclick = () => {
      const page = button.dataset.page;
      document
        .querySelectorAll("nav button")
        .forEach((b) => b.classList.toggle("active", b === button));
      for (const id of ["home", "gear", "plan"])
        $("#" + id).hidden = id !== page;
      history.replaceState(null, "", page === "plan" ? "/#plan" : "/");
      if (page === "plan") plan.show();
      if (page === "gear") busy(button, gear);
    }),
);
$("#login form").onsubmit = (e) => {
  e.preventDefault();
  busy(e.submitter, async () => {
    await api("login", { password: $("#password").value });
    $("#password").value = "";
    showWorkspace();
  });
};
$("#logout").onclick = (e) =>
  busy(e.currentTarget, async () => {
    await api("logout", {});
    remember(null);
    location.reload();
  });
$("#rows").onchange = (e) => {
  const id = Number(e.target.value);
  if (e.target.checked && selected.size >= 12) {
    e.target.checked = false;
    notify("12 activités maximum.");
    return;
  }
  if (e.target.checked) selected.add(id);
  else selected.delete(id);
  selection();
};
$("#rows").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.week) return plan.navigate(b.dataset.week);
  if (b.dataset.edit) edit(byId(b.dataset.edit));
  else busy(b, () => single(Number(b.dataset.download)));
};
$("#ideas").onclick = (e) => {
  if (e.target.dataset.group) merge(groups[e.target.dataset.group], true);
};
$("#refresh").onclick = refresh;
$("#limit").onchange = refresh;
$("#sport").onchange = render;
$("#query").oninput = render;
$("#merge").onclick = () => merge([...selected]);
$("#clear").onclick = () => {
  selected.clear();
  selection();
  render();
};
$("#close").onclick = () => modal.close();
modal.oncancel = (e) => {
  if ($("#close").disabled) e.preventDefault();
};
modal.onclose = () => revision++;
api("status")
  .then((data) => {
    demo = data.demo;
    if (demo || data.authenticated) showWorkspace();
    else $("#login").hidden = false;
  })
  .catch((e) => notify(e.message));
