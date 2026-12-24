"""Local, single-user HTTP interface for Strava Helper."""

import argparse
import json
import os
import secrets
from datetime import UTC, datetime, timedelta
from io import BytesIO
from threading import Lock
from time import monotonic
from typing import Any

import requests
from cachetools import TTLCache
from flask import Flask, Response, abort, request, send_file, session

from strava_utils.config import ROOT, setting
from strava_utils.domain import StravaActivity
from strava_utils.service import StravaService

app = Flask(__name__)
app.config.update(
    SECRET_KEY=secrets.token_bytes(32),
    SESSION_COOKIE_SECURE=bool(os.environ.get("RENDER")),
    SESSION_COOKIE_SAMESITE="Strict",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=12),
    MAX_CONTENT_LENGTH=64_000,
    DEMO=False,
)
service = StravaService()
# Keep the original streams available even after manual deletion on Strava.
previews: TTLCache[str, list[StravaActivity]] = TTLCache(maxsize=8, ttl=3600)
lock = Lock()
uploading: set[str] = set()
login_failures: list[float] = []


@app.before_request
def protect() -> None:
    if request.method == "POST" and (not request.is_json or request.headers.get("X-Helper") != "1"):
        abort(403)
    if request.endpoint not in {"index", "static", "favicon", "login", "status", "health"} and not (
        session.get("authenticated") or app.config["DEMO"]
    ):
        abort(401)


@app.after_request
def private(response: Response) -> Response:
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    return response


@app.errorhandler(requests.RequestException)
def upstream(error: requests.RequestException) -> tuple[dict[str, str], int]:
    code = error.response.status_code if error.response is not None else None
    messages = {429: "Quota Strava atteint. Réessaie plus tard.", 401: "Vérifie les identifiants Strava.", 404: "Activité introuvable sur Strava."}
    return {"error": messages.get(code, "Échec de la communication avec Strava. Vérifie ton compte avant de réessayer.")}, 502


@app.errorhandler(429)
def throttled(error: Exception) -> tuple[dict[str, str], int]:
    return {"error": "Trop de tentatives. Réessaie dans une minute."}, 429


@app.errorhandler(ValueError)
def invalid(error: ValueError) -> tuple[dict[str, str], int]:
    return {"error": str(error)}, 400


@app.get("/healthz")
def health() -> Response:
    required = ("APP_PASSWORD", "STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET", "STRAVA_REFRESH_TOKEN")
    ready = app.config["DEMO"] or all(setting(key) for key in required)
    return Response(status=200 if ready else 503)


@app.get("/favicon.ico")
def favicon() -> Response:
    return app.send_static_file("favicon.ico")


@app.get("/")
def index() -> Response:
    return send_file(ROOT / "html/index.html")


@app.get("/plan")
def plan() -> Response:
    return Response(status=302, headers={"Location": "/#plan"})


PLAN = json.loads((ROOT / "html/plan_marathon.json").read_text(encoding="utf-8"))


@app.get("/api/plan")
def schedule() -> dict[str, Any]:
    return {"weeks": PLAN}


@app.get("/api/plan-history")
def plan_history() -> dict[str, Any]:
    # Leave room for local time offsets and sessions shifted by up to three days.
    start = datetime.fromisoformat(PLAN[0]["days"][0]["iso_date"]).replace(tzinfo=UTC) - timedelta(days=4)
    end = datetime.fromisoformat(PLAN[-1]["days"][-1]["iso_date"]).replace(tzinfo=UTC) + timedelta(days=5)
    found: dict[int, StravaActivity] = {}
    for page in range(1, 21):
        batch = service.client.fetch_activities(limit=200, page=page, after=int(start.timestamp()), before=int(end.timestamp()))
        for raw in batch:
            activity = StravaActivity.from_api(raw)
            if {activity.activity_type, activity.sport_type} & {"Run", "TrailRun", "VirtualRun", "WeightTraining"}:
                found[activity.id] = activity
        if len(batch) < 200:
            items = list(found.values())
            suggestions = {a.id: name for a, name in StravaActivity.detect_WeightTraining(items)}
            return {"items": activity_rows(items, suggestions)}
    raise ValueError("Historique trop volumineux pour une synchronisation complète.")


@app.get("/api/status")
def status() -> dict[str, bool]:
    return {"demo": app.config["DEMO"], "authenticated": bool(session.get("authenticated"))}


@app.post("/api/login")
def login() -> dict[str, bool]:
    password = setting("APP_PASSWORD")
    if not password:
        raise ValueError("Configure APP_PASSWORD dans secrets.toml.")
    with lock:
        now = monotonic()
        login_failures[:] = [stamp for stamp in login_failures if now - stamp < 60]
        if len(login_failures) >= 10:
            abort(429)
        if not secrets.compare_digest(password.encode(), str(request.json.get("password", "")).encode()):
            login_failures.append(now)
            raise ValueError("Mot de passe incorrect.")
        login_failures.clear()
    session.permanent = True
    session["authenticated"] = True
    return {"ok": True}


@app.post("/api/logout")
def logout() -> dict[str, bool]:
    session.clear()
    return {"ok": True}


@app.get("/api/activities")
def activities() -> dict[str, Any]:
    limit = request.args.get("limit", 50, type=int)
    if limit not in (50, 100, 200):
        abort(400)
    items = service.get_recent_activities(limit)
    groups = StravaActivity.detect_commutes(items) or []
    suggestions = {a.id: name for a, name in service.get_weight_training_suggestions(items)}
    return {"items": activity_rows(items, suggestions), "groups": [[a.id for a in group] for group in groups]}


def activity_rows(items: list[StravaActivity], suggestions: dict[int, str]) -> list[dict[str, Any]]:
    rows = []
    for a in items:
        raw = a.raw
        rows.append(
            dict(
                id=a.id,
                name=a.name,
                sport=a.sport_type,
                type=a.activity_type,
                date=raw.get("start_date_local") or raw["start_date"],
                start=raw["start_date"],
                meters=raw.get("distance", 0),
                seconds=raw.get("moving_time", 0),
                climb=raw.get("total_elevation_gain", 0),
                suggestion=suggestions.get(a.id),
                prefix="" if a.has_emoji_prefix(a.name) else a._get_activity_emoji(a.activity_type),
            )
        )
    return rows


@app.get("/api/gear")
def gear() -> dict[str, Any]:
    bikes, shoes = service.get_athlete_gear()
    return {"bikes": bikes, "shoes": shoes}


def name_input() -> str:
    name = request.json.get("name")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Indique un nom.")
    return name.strip()


@app.get("/api/activity/<int:identifier>")
def detail(identifier: int) -> dict[str, str]:
    raw = service.client.fetch_activity(identifier)
    return {"description": raw.get("description") or ""}


@app.get("/api/weather/<int:identifier>")
def weather(identifier: int) -> dict[str, str]:
    if app.config["DEMO"]:
        return {"weather": "☀️ 13°C, ciel dégagé"}
    activity = StravaActivity.from_api(service.client.fetch_activity(identifier))
    return {"weather": activity._get_weather_description(activity)}


@app.post("/api/activity/<int:identifier>")
def edit(identifier: int) -> dict[str, bool]:
    description = request.json.get("description")
    if description is not None and not isinstance(description, str):
        abort(400)
    service.rename_activity(identifier, name_input(), description)
    return {"ok": True}


@app.post("/api/preview")
def preview() -> dict[str, str]:
    ids = request.json.get("ids")
    if not isinstance(ids, list) or not 1 <= len(ids) <= 12 or not all(type(i) is int and i > 0 for i in ids) or len(set(ids)) != len(ids):
        raise ValueError("Sélectionne entre 1 et 12 activités distinctes.")
    items = []
    for identifier in ids:
        activity = StravaActivity.from_api(service.client.fetch_activity(identifier))
        activity.streams = service.client.fetch_streams(identifier)
        StravaActivity.merge_to_gpx([activity])
        items.append(activity)
    items.sort(key=lambda a: a.raw["start_date"])
    token = secrets.token_urlsafe()
    with lock:
        previews[token] = items
    return {"token": token, "sport": StravaActivity.resolve_sport_type(items)}


def prepared(token: str) -> list[StravaActivity]:
    with lock:
        if token not in previews:
            raise ValueError("Aperçu expiré. Prépare à nouveau la fusion.")
        return previews[token]


@app.get("/api/preview/<token>")
def restore(token: str) -> dict[str, Any]:
    items = prepared(token)
    return {"token": token, "sport": StravaActivity.resolve_sport_type(items), "items": activity_rows(items, {})}


@app.get("/gpx/<token>/<int:identifier>")
def download(token: str, identifier: int) -> Response:
    items = [a for a in prepared(token) if not identifier or a.id == identifier]
    if not items:
        abort(404)
    data = StravaActivity.merge_to_gpx(items).encode()
    return send_file(BytesIO(data), mimetype="application/gpx+xml", as_attachment=True, download_name=f"{identifier or 'fusion'}.gpx")


@app.post("/api/upload/<token>")
def upload(token: str) -> dict[str, bool]:
    items = prepared(token)
    if app.config["DEMO"] or len(items) < 2:
        abort(403)
    name = name_input()
    with lock:
        if token in uploading or token not in previews:
            raise ValueError("Envoi déjà lancé.")
        uploading.add(token)
    try:
        ok, message = service.merge_and_upload(items, name)
        if not ok:
            raise ValueError(message or "Échec de l’envoi.")
        with lock:
            previews.pop(token, None)
        return {"ok": True}
    finally:
        with lock:
            uploading.remove(token)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--demo", action="store_true")
    parser.add_argument("--port", type=int, default=8501)
    args = parser.parse_args()
    if args.demo:
        from strava_utils.demo import DemoClient

        app.config["DEMO"] = True
        service.client = DemoClient()
    app.run(port=args.port)
