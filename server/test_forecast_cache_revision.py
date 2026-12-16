import unittest
from unittest.mock import patch

from server.services import forecast_service


class ForecastCacheRevisionTests(unittest.TestCase):
    def test_ignores_database_cache_without_current_revision(self):
        with patch.object(
            forecast_service,
            "forecasts_collection",
        ) as forecasts:
            forecasts.find_one.return_value = {
                "_id": "daily_forecast_cache",
                "revision": "outdated",
            }
            self.assertFalse(forecast_service._load_cache_from_db())


if __name__ == "__main__":
    unittest.main()
