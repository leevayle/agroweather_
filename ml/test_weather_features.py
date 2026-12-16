import unittest

import pandas as pd

from ml.model_training import build_training_samples
from ml.weather_features import build_feature_row


def make_history(dates):
    rows = []
    for index, day in enumerate(dates):
        rows.append(
            {
                "time": day,
                "tavg": float(index),
                "tmin": float(index - 2),
                "tmax": float(index + 2),
                "prcp": float(index % 2),
                "wspd": float(index + 1),
                "pres": float(1000 + index),
            }
        )
    return pd.DataFrame(rows)


class WeatherFeatureTests(unittest.TestCase):
    def test_features_use_calendar_day_lags_and_forecast_date(self):
        dates = pd.date_range("2025-01-01", periods=10)
        history = make_history(dates)

        features = build_feature_row(
            history,
            pd.Timestamp("2025-01-10"),
            ["tavg", "tavg_1d", "day_of_week", "month", "day_of_year"],
        )

        self.assertEqual(features.iloc[0]["tavg"], 8.0)
        self.assertEqual(features.iloc[0]["tavg_1d"], 7.0)
        self.assertEqual(features.iloc[0]["day_of_year"], 10)

    def test_legacy_feature_mode_preserves_existing_inference_lags(self):
        dates = pd.date_range("2025-01-01", periods=10)
        history = make_history(dates)

        features = build_feature_row(
            history,
            pd.Timestamp("2025-01-10"),
            ["tavg", "tavg_1d", "tavg_2d"],
            legacy=True,
        )

        self.assertEqual(features.iloc[0]["tavg"], 8.0)
        self.assertEqual(features.iloc[0]["tavg_1d"], 8.0)
        self.assertEqual(features.iloc[0]["tavg_2d"], 7.0)

    def test_training_samples_skip_missing_dates_and_source_boundary(self):
        dates = list(pd.date_range("2025-01-01", periods=5))
        dates.extend(pd.date_range("2025-01-07", periods=4))
        history = make_history(dates)
        sources = {day: "historical" for day in dates}
        sources[pd.Timestamp("2025-01-09")] = "open_meteo_estimate"
        sources[pd.Timestamp("2025-01-10")] = "open_meteo_estimate"

        samples = build_training_samples(
            history,
            sources,
            ["tavg", "tavg_1d"],
            "tavg",
        )

        self.assertEqual(
            list(samples["target_date"].dt.strftime("%Y-%m-%d")),
            ["2025-01-03", "2025-01-04", "2025-01-05"],
        )

    def test_training_row_matches_inference_feature_builder(self):
        dates = pd.date_range("2025-01-01", periods=10)
        history = make_history(dates)
        sources = {day: "historical" for day in dates}
        feature_names = ["tavg", "tavg_1d", "month"]

        samples = build_training_samples(
            history,
            sources,
            feature_names,
            "tavg",
        )
        training_row = samples.loc[
            samples["target_date"] == pd.Timestamp("2025-01-08"),
            feature_names,
        ].iloc[0]
        inference_row = build_feature_row(
            history,
            pd.Timestamp("2025-01-08"),
            feature_names,
        ).iloc[0]

        self.assertEqual(training_row.to_dict(), inference_row.to_dict())


if __name__ == "__main__":
    unittest.main()
