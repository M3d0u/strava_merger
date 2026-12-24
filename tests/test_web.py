import unittest
from unittest.mock import patch
from xml.etree import ElementTree

import requests
from flask.testing import FlaskClient
from werkzeug.test import TestResponse

import main
from strava_utils.demo import DemoClient


class WebTests(unittest.TestCase):
    def setUp(self) -> None:
        self.http: FlaskClient = main.app.test_client()
        self.client = DemoClient()
        self.enterContext(patch.object(main.service, "client", self.client))
        self.enterContext(patch("main.setting", return_value="test"))
        self.addCleanup(main.previews.clear)

    def post(self, url: str, **data: object) -> TestResponse:
        return self.http.post("/api/" + url, json=data, headers={"X-Helper": "1"})

    def login(self) -> None:
        self.assertEqual(self.post("login", password="test").status_code, 200)

    def test_authentication(self) -> None:
        self.assertEqual(self.http.get("/api/activities").status_code, 401)
        self.assertEqual(self.post("login", password="wrong").status_code, 400)
        self.assertEqual(self.http.post("/api/login", json={"password": "test"}).status_code, 403)
        self.login()
        self.assertEqual(self.http.get("/api/activities").get_json()["groups"], [[2, 3]])
        self.post("logout")
        self.assertEqual(self.http.get("/plan").status_code, 401)

    def test_edit_preserves_notes_and_reports_failure(self) -> None:
        self.login()
        self.client.items[1]["description"] = "Notes"
        self.assertEqual(self.post("activity/1", name="  Test ").status_code, 200)
        self.assertEqual(self.client.items[1]["description"], "Notes")
        self.assertEqual(self.client.items[1]["name"], "Test")
        with patch.object(self.client, "rename_activity", return_value=None):
            self.assertEqual(self.post("activity/1", name="Test").status_code, 400)
        with patch.object(self.client, "fetch_activities", side_effect=requests.Timeout()):
            self.assertEqual(self.http.get("/api/activities").status_code, 502)

    def test_preview_survives_missing_sources_and_failed_upload(self) -> None:
        self.login()
        token = self.post("preview", ids=[2, 3]).get_json()["token"]
        self.client.items.clear()
        rows = self.http.get("/api/preview/" + token).get_json()["items"]
        self.assertEqual([a["id"] for a in rows], [3, 2])
        with patch.object(main.service, "merge_and_upload", side_effect=[(False, "Erreur"), (True, None)]) as upload:
            self.assertEqual(self.post("upload/" + token, name="Fusion").status_code, 400)
            xml = self.http.get(f"/gpx/{token}/0").data
            self.assertEqual(len(ElementTree.fromstring(xml).findall(".//{*}trkseg")), 2)
            self.assertEqual(self.post("upload/" + token, name="Fusion").status_code, 200)
            self.assertEqual(self.post("upload/" + token, name="Fusion").status_code, 400)
            self.assertEqual(upload.call_count, 2)

    def test_preview_rejects_bad_selections(self) -> None:
        self.login()
        for ids in ([], [1, 1], [4], ["2"]):
            self.assertEqual(self.post("preview", ids=ids).status_code, 400)

    def test_plan_requires_login_and_includes_history_beyond_first_page(self) -> None:
        self.assertEqual(self.http.get("/api/plan").status_code, 401)
        self.assertEqual(self.http.get("/api/plan-history").status_code, 401)
        self.login()
        weeks = self.http.get("/api/plan").get_json()["weeks"]
        self.assertEqual(len(weeks), 29)
        self.assertEqual(weeks[-1]["days"][-1]["iso_date"], "2027-04-04")
        pages = [[self.client.items[2]] * 199 + [self.client.items[1]], [self.client.items[4]]]
        with patch.object(self.client, "fetch_activities", side_effect=pages) as fetch:
            data = self.http.get("/api/plan-history").get_json()
            self.assertEqual([a["id"] for a in data["items"]], [1, 4])
            self.assertEqual(fetch.call_args.kwargs["page"], 2)
            self.assertLess(fetch.call_args.kwargs["after"], fetch.call_args.kwargs["before"])

    def test_plan_history_includes_alternating_strength_suggestion(self) -> None:
        self.login()
        sessions = [
            {"id": 2, "type": "WeightTraining", "name": "Musculation", "start_date": "2026-12-18T10:00:00Z"},
            {"id": 1, "type": "WeightTraining", "name": "🏋️‍♀️ Upper A", "start_date": "2026-12-14T10:00:00Z"},
        ]
        with patch.object(self.client, "fetch_activities", return_value=sessions):
            items = self.http.get("/api/plan-history").get_json()["items"]
        self.assertEqual(items[0]["suggestion"], "🏋️‍♀️ Upper B")

    def test_health_and_login_throttling(self) -> None:
        self.addCleanup(main.login_failures.clear)
        self.assertEqual(self.http.get("/healthz").status_code, 200)
        with patch("main.setting", return_value=""):
            self.assertEqual(self.http.get("/healthz").status_code, 503)
        for _ in range(10):
            self.post("login", password="incorrect")
        self.assertEqual(self.post("login", password="incorrect").status_code, 429)
