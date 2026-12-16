import numpy as np
import pandas as pd

from ml.weather_features import (
    WEATHER_COLUMNS,
    build_feature_rows,
    feature_history_dates,
)


REQUIRED_COLUMNS = ("time",) + WEATHER_COLUMNS


def load_weather_data(data_path, continuation_path):
    data = pd.read_csv(data_path)
    missing_columns = sorted(set(REQUIRED_COLUMNS) - set(data.columns))
    if missing_columns:
        raise ValueError(
            "Dataset is missing required columns: "
            + ", ".join(missing_columns)
        )

    data["time"] = pd.to_datetime(data["time"], errors="raise").dt.normalize()
    if data["time"].duplicated().any():
        raise ValueError("Dataset contains duplicate dates.")
    data = data.sort_values("time").reset_index(drop=True)

    for column in WEATHER_COLUMNS:
        data[column] = pd.to_numeric(data[column], errors="raise")
    values = data.loc[:, WEATHER_COLUMNS].to_numpy(dtype=float)
    if not np.isfinite(values).all():
        raise ValueError("Dataset contains non-finite weather values.")

    continuation = pd.read_csv(continuation_path, usecols=["time"])
    continuation["time"] = pd.to_datetime(
        continuation["time"],
        errors="raise",
    ).dt.normalize()
    if continuation["time"].duplicated().any():
        raise ValueError("Continuation dataset contains duplicate dates.")

    dates = set(data["time"])
    missing_continuation_dates = set(continuation["time"]) - dates
    if missing_continuation_dates:
        raise ValueError(
            "Continuation dates are missing from the merged dataset."
        )

    continuation_dates = set(continuation["time"])
    source_by_date = {
        row.time: (
            "open_meteo_estimate"
            if row.time in continuation_dates
            else "historical"
        )
        for row in data.itertuples(index=False)
    }
    return data, source_by_date


def build_training_samples(data, source_by_date, feature_names, target_column):
    if target_column not in WEATHER_COLUMNS:
        raise ValueError(f"Unsupported target column: {target_column}")

    target_values = data.set_index("time")[target_column].to_dict()
    available_dates = set(data["time"])
    sample_dates = []
    for target_date in data["time"]:
        input_dates = feature_history_dates(target_date, feature_names)
        required_dates = set(input_dates.values())
        if not required_dates.issubset(available_dates):
            continue

        target_source = source_by_date[target_date]
        if any(source_by_date[item] != target_source for item in required_dates):
            continue
        sample_dates.append(target_date)

    feature_rows = build_feature_rows(data, sample_dates, feature_names)
    samples = []
    for target_date, feature_row in zip(sample_dates, feature_rows.to_dict("records")):
        row = feature_row
        row["target_date"] = target_date
        row["target"] = float(target_values[target_date])
        row["source"] = source_by_date[target_date]
        samples.append(row)

    return pd.DataFrame(samples)
