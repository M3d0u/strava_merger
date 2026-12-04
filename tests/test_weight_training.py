import unittest
from unittest.mock import Mock

from strava_utils.domain import StravaActivity
from strava_utils.service import StravaService


def activity(identifier: int, name: str, activity_type: str = "WeightTraining") -> StravaActivity:
    return StravaActivity.from_api(
        {
            "id": identifier,
            "name": name,
            "type": activity_type,
            "start_date": f"2026-11-{identifier:02d}T10:00:00Z",
        }
    )


class WeightTrainingTests(unittest.TestCase):
    def test_alternates_in_both_directions_regardless_of_input_order(self) -> None:
        for previous, expected in [("💪 Upper A", "🏋️‍♀️ Upper B"), ("🏋️‍♀️ upper b", "🏋️‍♀️ Upper A")]:
            current = activity(3, "Musculation")
            self.assertEqual(
                StravaActivity.detect_WeightTraining([activity(1, previous), current, activity(2, "Run", "Run")]),
                [(current, expected)],
            )

    def test_preserves_any_emoji_prefix(self) -> None:
        for name in ["💪 Musculation", "☀️ Séance", "✅ Upper A", "🏋️‍♀️ Upper B", "  🔥 Training"]:
            self.assertEqual(StravaActivity.detect_WeightTraining([activity(1, "Upper A"), activity(2, name)]), [])

    def test_upper_without_emoji_still_needs_renaming(self) -> None:
        current = activity(2, "Upper A")
        self.assertEqual(StravaActivity.detect_WeightTraining([current, activity(1, "💪 Upper A")]), [(current, "🏋️‍♀️ Upper B")])

    def test_does_not_guess_when_previous_session_is_unknown(self) -> None:
        for previous in ["Musculation", "Upper A / Upper B", "Uppercut", "🏋️‍♀️ Push"]:
            self.assertEqual(StravaActivity.detect_WeightTraining([activity(1, previous), activity(2, "Musculation")]), [])
        self.assertEqual(StravaActivity.detect_WeightTraining([activity(2, "Musculation")]), [])

    def test_fetches_previous_weight_session_across_pages(self) -> None:
        service = StravaService.__new__(StravaService)
        service.client = Mock()
        service.client.fetch_activities.side_effect = [
            [activity(3, "Run", "Run").raw, activity(2, "Ride", "Ride").raw],
            [activity(1, "💪 Upper B").raw],
        ]
        current = activity(5, "Musculation")
        self.assertEqual(service.get_weight_training_suggestions([current, activity(4, "Run", "Run")]), [(current, "🏋️‍♀️ Upper A")])
        self.assertEqual(service.client.fetch_activities.call_count, 2)
        service.client.fetch_activities.assert_called_with(limit=2, page=3)

    def test_no_history_fetch_for_renamed_session(self) -> None:
        service = StravaService.__new__(StravaService)
        service.client = Mock()
        self.assertEqual(service.get_weight_training_suggestions([activity(2, "💪 Upper A")]), [])
        service.client.fetch_activities.assert_not_called()


if __name__ == "__main__":
    unittest.main()
