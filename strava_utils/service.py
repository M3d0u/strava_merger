"""Application Service coordinating domain models and infrastructure clients."""

import time
from typing import Any

from strava_utils.constants import (
    STRAVA_FIELD_ACTIVITY_ID,
    STRAVA_FIELD_BIKES,
    STRAVA_FIELD_CODE,
    STRAVA_FIELD_DISTANCE,
    STRAVA_FIELD_ERROR,
    STRAVA_FIELD_ERRORS,
    STRAVA_FIELD_FIELD,
    STRAVA_FIELD_ID,
    STRAVA_FIELD_MESSAGE,
    STRAVA_FIELD_RESOURCE,
    STRAVA_FIELD_SHOES,
)
from strava_utils.domain import StravaActivity
from strava_utils.strava_client import StravaAPIClient


class StravaService:
    def __init__(self) -> None:
        self.client = StravaAPIClient()

    def get_recent_activities(self, limit: int = 12) -> list[StravaActivity]:
        """Fetch and convert raw API entries into domain entities.

        Args:
            limit (int): The maximum number of activities to fetch.

        Returns:
            list[StravaActivity]: A list of StravaActivity instances.
        """
        raw_data = self.client.fetch_activities(limit=limit)
        if not raw_data:
            return []
        return [StravaActivity.from_api(a) for a in raw_data]

    def get_athlete_gear(self) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """Fetch active bikes and shoes with their distances.

        Returns:
            tuple[list[dict[str, Any]], list[dict[str, Any]]]: Lists of bikes and shoes with formatted distance_km.
        """
        athlete_data = self.client.fetch_athlete()
        if not athlete_data:
            return [], []

        bikes = athlete_data.get(STRAVA_FIELD_BIKES, [])
        shoes = athlete_data.get(STRAVA_FIELD_SHOES, [])

        for bike in bikes:
            bike["distance_km"] = round(bike.get(STRAVA_FIELD_DISTANCE, 0) / 1000, 1)
        for shoe in shoes:
            shoe["distance_km"] = round(shoe.get(STRAVA_FIELD_DISTANCE, 0) / 1000, 1)

        return bikes, shoes

    def get_weight_training_suggestions(self, activities: list[StravaActivity]) -> list[tuple[StravaActivity, str]]:
        """Find the previous weight session, including beyond the displayed activities."""
        weight_activities = [activity for activity in activities if activity.activity_type == "WeightTraining"]
        if not weight_activities:
            return []
        latest = max(weight_activities, key=lambda activity: activity.raw.get("start_date", ""))
        if StravaActivity.has_emoji_prefix(latest.name):
            return []

        page = 2
        while len(weight_activities) < 2:
            raw_activities = self.client.fetch_activities(limit=len(activities), page=page)
            if not raw_activities:
                break
            older_activities = [StravaActivity.from_api(payload) for payload in raw_activities]
            known_ids = {activity.id for activity in weight_activities}
            weight_activities.extend(
                activity for activity in older_activities if activity.activity_type == "WeightTraining" and activity.id not in known_ids
            )
            if len(raw_activities) < len(activities):
                break
            page += 1

        return StravaActivity.detect_WeightTraining(weight_activities)

    def get_delete_url(self, activity: StravaActivity) -> str:
        """Get the direct link to delete an activity on Strava.

        Args:
            activity (StravaActivity): The StravaActivity instance to delete.

        Returns:
            str: The direct link to delete the activity.
        """
        return self.client.link_to_delete_activity(activity.id)

    def rename_activity(self, activity_id: int, new_name: str, description: str | None = None) -> None:
        """Rename an individual activity.

        Args:
            activity_id (int): The ID of the activity to rename.
            new_name (str): The new name for the activity.
            description (str, optional): An optional description for the activity.
        """
        if not self.client.rename_activity(activity_id, new_name, description=description):
            raise ValueError("Strava a refusé la modification.")

    def _format_error(self, response_dict: dict[str, Any] | None) -> str:
        """Extract and format error messages from Strava API responses.

        Args:
            response_dict (dict[str, Any] | None): The response dictionary from the Strava API.

        Returns:
            str: A formatted error message.
        """
        if not response_dict:
            return "Aucune réponse de l'API Strava."

        if STRAVA_FIELD_ERROR in response_dict and response_dict[STRAVA_FIELD_ERROR]:
            return str(response_dict[STRAVA_FIELD_ERROR])

        message = str(response_dict.get(STRAVA_FIELD_MESSAGE, "Erreur inconnue"))
        errors = response_dict.get(STRAVA_FIELD_ERRORS)
        if errors and isinstance(errors, list):
            err_details = []
            for err in errors:
                if isinstance(err, dict):
                    field = err.get(STRAVA_FIELD_FIELD, "")
                    code = err.get(STRAVA_FIELD_CODE, "")
                    resource = err.get(STRAVA_FIELD_RESOURCE, "")
                    err_details.append(f"{resource} {field}: {code}")
                else:
                    err_details.append(str(err))
            return f"{message} ({', '.join(err_details)})"
        return message

    def _poll_upload_status(self, upload_id: int, sport_type: str | None = None) -> tuple[bool, str | None, bool]:
        """
        Polls Strava until processing is complete or fails.

        Args:
            upload_id (int): The ID of the upload.
            sport_type (str | None): Optional sport type to set on the created activity.

        Returns:
            tuple[bool, str | None, bool]: A tuple containing the success status, error message, and duplicate flag.
        """
        max_polling_attempts = 10
        polling_delay = 2

        for _ in range(max_polling_attempts):
            time.sleep(polling_delay)
            status = self.client.check_upload_status(upload_id)

            if not status:
                continue

            if status.get(STRAVA_FIELD_ERROR):
                error_msg = str(status.get(STRAVA_FIELD_ERROR))
                is_duplicate = "duplicate of" in error_msg.lower()
                return False, f"Erreur de traitement Strava : {error_msg}", is_duplicate

            activity_id = status.get(STRAVA_FIELD_ACTIVITY_ID)
            if activity_id:
                self.client.mute_activity(activity_id, sport_type=sport_type)
                return True, None, False

        return False, "Le traitement de l'activité sur Strava a expiré sans confirmation.", False

    def merge_and_upload(
        self,
        activities: list[StravaActivity],
        target_name: str,
        sport_type: str | None = None,
    ) -> tuple[bool, str | None]:
        """Coordinate loading missing streams, compiling GPX, and uploading.

        Args:
            activities (list[StravaActivity]): List of StravaActivity instances to merge.
            target_name (str): The name for the merged activity.
            sport_type (str | None): Optional sport type override. If None, it is resolved from activities.

        Returns:
            tuple[bool, str | None]: A tuple containing the success status and error message.
        """
        if sport_type is None:
            sport_type = StravaActivity.resolve_sport_type(activities)

        for act in activities:
            if not act.streams:
                act.streams = self.client.fetch_streams(act.id)

        try:
            gpx_xml = StravaActivity.merge_to_gpx(activities, sport_type=sport_type)
        except ValueError as e:
            return False, str(e)

        # Generate weather description for each initial activity chronologically
        description = StravaActivity.generate_merge_description(activities)

        max_upload_attempts = 3
        base_retry_delay = 5

        for attempt in range(max_upload_attempts):
            upload_res = self.client.upload_gpx(
                gpx_xml,
                target_name,
                description=description,
                sport_type=sport_type,
            )

            # Scenario A: Immediate failure on POST
            if not upload_res or STRAVA_FIELD_ID not in upload_res:
                error_msg = self._format_error(upload_res)
                if "duplicate of" in error_msg.lower() and attempt < max_upload_attempts - 1:
                    time.sleep(base_retry_delay)
                    continue
                return False, f"La requête d'envoi a été rejetée par Strava : {error_msg}"

            # Scenario B: Async polling via helper
            success, error_msg, is_duplicate = self._poll_upload_status(
                upload_res[STRAVA_FIELD_ID],
                sport_type=sport_type,
            )

            if success:
                return True, None

            if is_duplicate and attempt < max_upload_attempts - 1:
                time.sleep(base_retry_delay)
                continue

            return False, error_msg

        return False, "Échec suite à des duplications répétées sur Strava."
