"""Synthetic local data. No network access."""

from datetime import datetime, timedelta
from typing import Any

from strava_utils.strava_client import StravaAPIClient


class DemoClient(StravaAPIClient):
    def __init__(self) -> None:
        self.items = {}
        for i, (day, hour, name, sport, meters, minutes, climb) in enumerate(
            [
                (0, 8, "Footing au parc", "Run", 8240, 42, 48),
                (1, 18, "Retour à vélo", "Ride", 9640, 29, 63),
                (1, 8, "Trajet du matin", "Ride", 9120, 26, 42),
                (0, 10, "Musculation", "WeightTraining", 0, 78, 0),
                (3, 9, "Sortie longue · Bords de Seine", "Run", 18600, 98, 124),
                (5, 18, "Fractionné 8 × 400 m", "Run", 10200, 52, 40),
                (6, 9, "Boucle de Chevreuse", "Ride", 47650, 124, 392),
                (1, 10, "10 km du dimanche", "Run", 10050, 39, 28),
                (4, 12, "Footing facile", "Run", 6110, 34, 28),
                (8, 7, "💪 Upper A", "WeightTraining", 0, 48, 0),
            ],
            1,
        ):
            start = (datetime.now() - timedelta(days=day)).replace(hour=hour, minute=12, second=0, microsecond=0).isoformat() + "Z"
            self.items[i] = dict(
                id=i,
                name=name,
                type=sport,
                distance=meters,
                moving_time=minutes * 60,
                total_elevation_gain=climb,
                start_date=start,
                start_date_local=start,
            )

    def fetch_activity(self, activity_id: int) -> dict[str, Any]:
        if activity_id not in self.items:
            raise ValueError("Activité inconnue.")
        return self.items[activity_id]

    def fetch_activities(self, limit: int = 12, page: int = 1, *, after: int | None = None, before: int | None = None) -> Any:
        return sorted(self.items.values(), key=lambda item: item["start_date"], reverse=True)[(page - 1) * limit : page * limit]

    def fetch_athlete(self) -> dict[str, Any]:
        return {
            "shoes": [{"name": "Tempo", "distance": 812000, "primary": True}, {"name": "Trail", "distance": 242000}],
            "bikes": [{"name": "Vélo de route", "distance": 3422000}],
        }

    def fetch_streams(self, activity_id: int) -> Any:
        if not self.fetch_activity(activity_id)["distance"]:
            return {}
        return {"latlng": {"data": [[48.85, 2.3], [48.851, 2.301]]}, "time": {"data": [0, 60]}}

    def rename_activity(self, activity_id: int, new_name: str, description: str | None = None) -> Any:
        item = self.fetch_activity(activity_id)
        item["name"] = new_name
        if description is not None:
            item["description"] = description
        return item
