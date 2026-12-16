import re
from datetime import timedelta

import pandas as pd


CALENDAR_FEATURES = {"day_of_week", "month", "day_of_year"}
WEATHER_COLUMNS = ("tavg", "tmin", "tmax", "prcp", "wspd", "pres")

FEATURES = {
    "temperature": [
        "tavg", "tmin", "tmax",
        "tavg_1d", "tmin_1d", "tmax_1d",
        "tavg_2d", "tmin_2d", "tmax_2d",
        "tavg_3d", "tmin_3d", "tmax_3d",
        "tavg_4d", "tmin_4d", "tmax_4d",
        "tavg_7d", "tmin_7d", "tmax_7d",
        "day_of_week", "month", "day_of_year",
    ],
    "rainfall": [
        "tavg", "tmin", "tmax", "prcp", "wspd", "pres",
        "prcp_1d", "prcp_2d", "prcp_3d", "prcp_4d", "prcp_7d",
        "tavg_1d", "tmin_1d", "tmax_1d",
        "tavg_2d", "tmin_2d", "tmax_2d",
        "wspd_1d", "wspd_2d", "pres_1d", "pres_2d",
        "day_of_week", "month", "day_of_year",
    ],
    "wind_speed": [
        "tavg", "tmin", "tmax", "prcp", "wspd", "pres",
        "wspd_1d", "wspd_2d", "wspd_3d", "wspd_4d", "wspd_7d",
        "tavg_1d", "tmin_1d", "tmax_1d",
        "tavg_2d", "tmin_2d", "tmax_2d",
        "prcp_1d", "prcp_2d", "prcp_3d",
        "pres_1d", "pres_2d",
        "day_of_week", "month", "day_of_year",
    ],
    "pressure": [
        "tavg", "tmin", "tmax", "prcp", "wspd", "pres",
        "pres_1d", "pres_2d", "pres_3d", "pres_4d", "pres_7d",
        "tavg_1d", "tmin_1d", "tmax_1d",
        "tavg_2d", "tmin_2d", "tmax_2d",
        "prcp_1d", "prcp_2d", "prcp_3d",
        "wspd_1d", "wspd_2d", "wspd_3d",
        "day_of_week", "month", "day_of_year",
    ],
}


def feature_history_dates(prediction_date, feature_names, legacy=False):
    prediction_date = pd.Timestamp(prediction_date).normalize()
    dates = {}
    for name in feature_names:
        if name in CALENDAR_FEATURES:
            continue
        match = re.fullmatch(r"([a-z]+)(?:_(\d+)d)?", name)
        if not match:
            raise ValueError(f"Unrecognized weather feature: {name}")
        lag = int(match.group(2) or 0)
        offset = max(lag, 1) if legacy else lag + 1
        dates[name] = prediction_date - timedelta(days=offset)
    return dates


def _feature_values(indexed, prediction_date, feature_names, legacy):
    prediction_date = pd.Timestamp(prediction_date).normalize()
    row = {}
    for name, history_date in feature_history_dates(
        prediction_date,
        feature_names,
        legacy=legacy,
    ).items():
        column = re.fullmatch(r"([a-z]+)(?:_(\d+)d)?", name).group(1)
        if column not in indexed.columns:
            raise ValueError(f"Weather history is missing the '{column}' column.")
        if history_date not in indexed.index:
            raise ValueError(
                f"Missing weather history for {name} on "
                f"{history_date.date()}."
            )
        row[name] = indexed.at[history_date, column]

    calendar_values = {
        "day_of_week": prediction_date.day_of_week,
        "month": prediction_date.month,
        "day_of_year": prediction_date.day_of_year,
    }
    for name in feature_names:
        if name in CALENDAR_FEATURES:
            row[name] = calendar_values[name]
    return {name: row[name] for name in feature_names}


def build_feature_row_from_index(
    indexed_history,
    prediction_date,
    feature_names,
    legacy=False,
):
    if not isinstance(indexed_history.index, pd.DatetimeIndex):
        raise ValueError("Weather history index must contain dates.")
    return pd.DataFrame(
        [
            _feature_values(
                indexed_history,
                prediction_date,
                feature_names,
                legacy,
            )
        ],
        columns=feature_names,
    )


def build_feature_rows(history, prediction_dates, feature_names, legacy=False):
    if "time" not in history.columns:
        raise ValueError("Weather history must contain a 'time' column.")

    dated = history.copy()
    dated["time"] = pd.to_datetime(dated["time"], errors="raise").dt.normalize()
    if dated["time"].duplicated().any():
        raise ValueError("Weather history contains duplicate dates.")
    indexed = dated.set_index("time")
    rows = [
        _feature_values(indexed, prediction_date, feature_names, legacy)
        for prediction_date in prediction_dates
    ]
    return pd.DataFrame(rows, columns=feature_names)


def build_feature_row(history, prediction_date, feature_names, legacy=False):
    return build_feature_rows(
        history,
        [prediction_date],
        feature_names,
        legacy=legacy,
    )
