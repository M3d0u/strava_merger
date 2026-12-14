"""Strava api wrapper"""

from threading import Lock
from time import time
from typing import Any, cast

import requests

from strava_utils.config import setting
from strava_utils.constants import (
    STRAVA_FIELD_ACTIVITY_TYPE,
    STRAVA_FIELD_DESCRIPTION,
    STRAVA_FIELD_HIDE_FROM_HOME,
    STRAVA_FIELD_NAME,
    STRAVA_FIELD_SPORT_TYPE,
    STRAVA_SUFFIX_ACTIVITY,
    STRAVA_SUFFIX_ATHLETE,
    STRAVA_SUFFIX_UPLOAD,
    STRAVA_URL,
)


class StravaAPIClient:
    def __init__(self) -> None:
        self.client_id = setting("STRAVA_CLIENT_ID")
        self.client_secret = setting("STRAVA_CLIENT_SECRET")
        self.refresh_token = setting("STRAVA_REFRESH_TOKEN")
        self._access_token = ""
        self._expires = 0
        self._lock = Lock()

    @property
    def access_token(self) -> str:
        with self._lock:
            if time() >= self._expires:
                payload = {
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "refresh_token": self.refresh_token,
                    "grant_type": "refresh_token",
                }
                res = requests.post(f"{STRAVA_URL}/oauth/token", data=payload, timeout=15)
                res.raise_for_status()
                tokens = res.json()
                self._access_token = tokens["access_token"]
                self.refresh_token = tokens.get("refresh_token", self.refresh_token)
                self._expires = int(tokens["expires_at"]) - 60
            return self._access_token

    def _build_header(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.access_token}"}

    def fetch_activity(self, activity_id: int) -> dict[str, Any]:
        url = f"{STRAVA_URL}/{STRAVA_SUFFIX_ACTIVITY}/{activity_id}"
        res = requests.get(url, headers=self._build_header(), timeout=15)
        res.raise_for_status()
        return cast(dict[str, Any], res.json())

    def fetch_streams(self, activity_id: int) -> Any:
        """Retrieve activity streams"""
        url = f"{STRAVA_URL}/{STRAVA_SUFFIX_ACTIVITY}/{activity_id}/streams"
        params = {"keys": "latlng,time,altitude,heartrate", "key_by_type": "true"}
        res = requests.get(url, timeout=20, headers=self._build_header(), params=params)
        res.raise_for_status()
        return res.json()

    def fetch_activities(self, limit: int = 12, page: int = 1, *, after: int | None = None, before: int | None = None) -> Any:
        """Retrieve recent activities"""
        res = requests.get(
            f"{STRAVA_URL}/{STRAVA_SUFFIX_ATHLETE}/activities",
            params={"per_page": limit, "page": page, "after": after, "before": before},
            timeout=20,
            headers=self._build_header(),
        )
        res.raise_for_status()
        return res.json()

    def fetch_athlete(self) -> dict[str, Any]:
        """Retrieve the complete athlete profile (including bikes and shoes)."""
        res = requests.get(f"{STRAVA_URL}/{STRAVA_SUFFIX_ATHLETE}", timeout=20, headers=self._build_header())
        res.raise_for_status()
        return res.json()

    def upload_gpx(
        self,
        gpx_xml: str,
        name: str,
        description: str | None = None,
        sport_type: str | None = None,
    ) -> dict[str, Any] | None:
        """Upload GPX file to Strava"""
        files = {"file": ("merged.gpx", gpx_xml, "application/gpx+xml")}
        data: dict[str, Any] = {STRAVA_FIELD_NAME: name, "data_type": "gpx"}
        if description is not None:
            data[STRAVA_FIELD_DESCRIPTION] = description
        if sport_type is not None:
            data[STRAVA_FIELD_SPORT_TYPE] = sport_type
            data[STRAVA_FIELD_ACTIVITY_TYPE] = sport_type.lower()
        res = requests.post(f"{STRAVA_URL}/{STRAVA_SUFFIX_UPLOAD}", timeout=20, headers=self._build_header(), data=data, files=files)
        try:
            return cast(dict[str, Any], res.json())
        except Exception:
            return None

    def link_to_delete_activity(self, activity_id: int) -> str:
        """Create a direct link to delete an activity."""
        return f"{STRAVA_URL}/activities/{activity_id}"

    def rename_activity(self, activity_id: int, new_name: str, description: str | None = None) -> Any:
        """Rename an activity."""
        data: dict[str, Any] = {STRAVA_FIELD_NAME: new_name}
        if description is not None:
            data[STRAVA_FIELD_DESCRIPTION] = description
        res = requests.put(f"{STRAVA_URL}/{STRAVA_SUFFIX_ACTIVITY}/{activity_id}", timeout=20, headers=self._build_header(), data=data)
        return res.json() if res.status_code in [200, 201] else None

    def check_upload_status(self, upload_id: int) -> dict[str, Any] | None:
        """Check the background processing status of an uploaded activity."""
        url = f"{STRAVA_URL}/{STRAVA_SUFFIX_UPLOAD}/{upload_id}"
        res = requests.get(url, timeout=20, headers=self._build_header())
        try:
            return cast(dict[str, Any], res.json())
        except Exception:
            return None

    def mute_activity(self, activity_id: int, sport_type: str | None = None) -> dict[str, Any] | None:
        """Mute the activity (hide it from home and club feeds) and optionally set sport type."""
        data: dict[str, Any] = {STRAVA_FIELD_HIDE_FROM_HOME: "true"}
        if sport_type is not None:
            data[STRAVA_FIELD_SPORT_TYPE] = sport_type
        res = requests.put(f"{STRAVA_URL}/{STRAVA_SUFFIX_ACTIVITY}/{activity_id}", timeout=20, headers=self._build_header(), data=data)
        return res.json() if res.status_code in [200, 201] else None
