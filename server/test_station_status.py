import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from server.api.weather import current_weather
from server.services.weather_service import is_station_online


class StationStatusTests(unittest.TestCase):
    def test_recent_reading_is_online(self):
        now = datetime(2026, 12, 12, 12, tzinfo=timezone.utc)

        self.assertTrue(
            is_station_online(now - timedelta(seconds=599), now=now)
        )

    def test_reading_at_offline_threshold_is_offline(self):
        now = datetime(2026, 12, 12, 12, tzinfo=timezone.utc)

        self.assertFalse(
            is_station_online(now - timedelta(seconds=600), now=now)
        )

    def test_missing_or_invalid_timestamp_is_offline(self):
        self.assertFalse(is_station_online(None))
        self.assertFalse(is_station_online("not-a-timestamp"))

    def test_current_endpoint_reports_stale_readings_offline(self):
        stale_reading = {
            "timestamp": datetime.now(timezone.utc) - timedelta(minutes=10),
            "temperature_c": 20,
        }

        with patch(
            "server.api.weather.get_current_weather",
            return_value=stale_reading,
        ):
            response = current_weather()

        self.assertEqual(response["status"], "offline")


if __name__ == "__main__":
    unittest.main()
