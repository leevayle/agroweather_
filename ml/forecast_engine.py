from pathlib import Path
import os

import joblib
import pandas as pd
from dotenv import load_dotenv

if __package__:
    from .weather_features import FEATURES, build_feature_row_from_index
else:
    from weather_features import FEATURES, build_feature_row_from_index


# ============================================================
# PROJECT PATHS
# ============================================================

# forecast_engine.py is located at:
#
# C:\agroweather\ml\forecast_engine.py
#
# parents[0] = ml
# parents[1] = agroweather
#
# Therefore parents[1] gives us the project root.
PROJECT_ROOT = Path(__file__).resolve().parents[1]


# ============================================================
# LOAD ENVIRONMENT VARIABLES
# ============================================================

ENV_FILE = PROJECT_ROOT / ".env"

load_dotenv(ENV_FILE)


# ============================================================
# HELPER FOR PROJECT PATHS
# ============================================================

def resolve_project_path(value: str) -> Path:
    """
    Convert a configured path into an absolute path.

    Relative paths are resolved from the AgroWeather
    project root.

    Absolute paths are used exactly as provided.
    """

    path = Path(value)

    if path.is_absolute():
        return path

    return PROJECT_ROOT / path


# ============================================================
# ML PATH CONFIGURATION
# ============================================================

DATA_PATH = resolve_project_path(
    os.getenv(
        "ML_DATA_PATH",
        "ml/data/kisii_updated.csv"
    )
)

MODEL_DIR = resolve_project_path(
    os.getenv(
        "ML_MODEL_DIR",
        "ml/models/kisii_updated"
    )
)

DEFAULT_DATE_ALIGNED_MODEL_FILES = {
    "temperature_avg_model.pkl",
    "temperature_min_model.pkl",
    "temperature_max_model.pkl",
    "rain_classifier.pkl",
    "rainfall_amount_model.pkl",
    "wind_speed_model.pkl",
    "pressure_model.pkl",
}
DATE_ALIGNED_MODEL_FILES = {
    item.strip()
    for item in os.getenv(
        "ML_DATE_ALIGNED_MODEL_FILES",
        ",".join(sorted(DEFAULT_DATE_ALIGNED_MODEL_FILES)),
    ).split(",")
    if item.strip()
}
VALID_MODEL_FILES = DEFAULT_DATE_ALIGNED_MODEL_FILES
invalid_feature_models = DATE_ALIGNED_MODEL_FILES - VALID_MODEL_FILES
if invalid_feature_models:
    raise ValueError(
        "ML_DATE_ALIGNED_MODEL_FILES contains unknown model files: "
        + ", ".join(sorted(invalid_feature_models))
    )


def _features_for_model(history, prediction_date, feature_names, model_filename):
    return build_feature_row_from_index(
        history,
        prediction_date,
        feature_names,
        legacy=model_filename not in DATE_ALIGNED_MODEL_FILES,
    )


# ============================================================
# VALIDATE REQUIRED PATHS
# ============================================================

if not DATA_PATH.exists():
    raise FileNotFoundError(
        f"ML dataset was not found:\n{DATA_PATH}\n\n"
        f"Check ML_DATA_PATH in:\n{ENV_FILE}"
    )


if not MODEL_DIR.exists():
    raise FileNotFoundError(
        f"ML model directory was not found:\n{MODEL_DIR}\n\n"
        f"Check ML_MODEL_DIR in:\n{ENV_FILE}"
    )


# ============================================================
# MODEL FILE PATHS
# ============================================================

TEMPERATURE_AVG_MODEL_PATH = (
    MODEL_DIR / "temperature_avg_model.pkl"
)

TEMPERATURE_MIN_MODEL_PATH = (
    MODEL_DIR / "temperature_min_model.pkl"
)

TEMPERATURE_MAX_MODEL_PATH = (
    MODEL_DIR / "temperature_max_model.pkl"
)

RAIN_CLASSIFIER_MODEL_PATH = (
    MODEL_DIR / "rain_classifier.pkl"
)

RAINFALL_AMOUNT_MODEL_PATH = (
    MODEL_DIR / "rainfall_amount_model.pkl"
)

WIND_SPEED_MODEL_PATH = (
    MODEL_DIR / "wind_speed_model.pkl"
)

PRESSURE_MODEL_PATH = (
    MODEL_DIR / "pressure_model.pkl"
)


# ============================================================
# VALIDATE MODEL FILES
# ============================================================

REQUIRED_MODEL_FILES = [
    TEMPERATURE_AVG_MODEL_PATH,
    TEMPERATURE_MIN_MODEL_PATH,
    TEMPERATURE_MAX_MODEL_PATH,
    RAIN_CLASSIFIER_MODEL_PATH,
    RAINFALL_AMOUNT_MODEL_PATH,
    WIND_SPEED_MODEL_PATH,
    PRESSURE_MODEL_PATH,
]


for model_path in REQUIRED_MODEL_FILES:

    if not model_path.exists():

        raise FileNotFoundError(
            f"Required ML model was not found:\n"
            f"{model_path}"
        )


# ============================================================
# LOAD MODELS
# ============================================================

temperature_avg_model = joblib.load(
    TEMPERATURE_AVG_MODEL_PATH
)

temperature_min_model = joblib.load(
    TEMPERATURE_MIN_MODEL_PATH
)

temperature_max_model = joblib.load(
    TEMPERATURE_MAX_MODEL_PATH
)

rain_classifier = joblib.load(
    RAIN_CLASSIFIER_MODEL_PATH
)

rain_amount_model = joblib.load(
    RAINFALL_AMOUNT_MODEL_PATH
)

wind_model = joblib.load(
    WIND_SPEED_MODEL_PATH
)

pressure_model = joblib.load(
    PRESSURE_MODEL_PATH
)


# ============================================================
# FASTER SINGLE-ROW PREDICTIONS
# ============================================================
#
# The forecast predicts one row at a time. For a single row, the
# thread pool a RandomForest starts on every predict() call costs far
# more than the prediction itself, so run the trees on one thread.

for _model in (
    temperature_avg_model,
    temperature_min_model,
    temperature_max_model,
    rain_classifier,
    rain_amount_model,
    wind_model,
    pressure_model,
):
    if hasattr(_model, "n_jobs"):
        _model.n_jobs = 1


# ============================================================
# LOAD HISTORICAL DATA
# ============================================================

data = pd.read_csv(DATA_PATH)

data["time"] = pd.to_datetime(
    data["time"]
)

data = (
    data
    .sort_values("time")
    .reset_index(drop=True)
)


# ============================================================
# VALIDATE DATA
# ============================================================

REQUIRED_COLUMNS = [
    "time",
    "tavg",
    "tmin",
    "tmax",
    "prcp",
    "wspd",
    "pres",
]


missing_columns = [
    column
    for column in REQUIRED_COLUMNS
    if column not in data.columns
]


if missing_columns:

    raise ValueError(
        "The ML dataset is missing required columns: "
        + ", ".join(missing_columns)
    )


if len(data) < 8:

    raise ValueError(
        "The ML dataset must contain at least 8 "
        "historical rows for lag features."
    )


# ============================================================
# MAIN FORECAST
# ============================================================

def forecast(start_date, end_date):

    start_date = pd.Timestamp(start_date)
    end_date = pd.Timestamp(end_date)

    if end_date < start_date:

        raise ValueError(
            "end_date must be on or after start_date"
        )

    history = data.copy()

    latest_date = history["time"].iloc[-1]

    future_dates = pd.date_range(
        start=latest_date + pd.Timedelta(days=1),
        end=end_date,
        freq="D"
    )

    results = []

    for date in future_dates:
        indexed_history = history.copy()
        indexed_history["time"] = pd.to_datetime(
            indexed_history["time"],
            errors="raise",
        ).dt.normalize()
        indexed_history = indexed_history.set_index("time")

        # ====================================================
        # TEMPERATURE
        # ====================================================

        avg_temp_X = _features_for_model(
            indexed_history,
            date,
            FEATURES["temperature"],
            "temperature_avg_model.pkl",
        )
        min_temp_X = _features_for_model(
            indexed_history,
            date,
            FEATURES["temperature"],
            "temperature_min_model.pkl",
        )
        max_temp_X = _features_for_model(
            indexed_history,
            date,
            FEATURES["temperature"],
            "temperature_max_model.pkl",
        )

        avg_temp = temperature_avg_model.predict(
            avg_temp_X
        )[0]

        min_temp = temperature_min_model.predict(
            min_temp_X
        )[0]

        max_temp = temperature_max_model.predict(
            max_temp_X
        )[0]

        min_temp = min(
            min_temp,
            avg_temp
        )

        max_temp = max(
            max_temp,
            avg_temp
        )

        # ====================================================
        # RAINFALL
        # ====================================================

        rain_classifier_X = _features_for_model(
            indexed_history,
            date,
            FEATURES["rainfall"],
            "rain_classifier.pkl",
        )
        rain_amount_X = _features_for_model(
            indexed_history,
            date,
            FEATURES["rainfall"],
            "rainfall_amount_model.pkl",
        )

        rain_prediction = rain_classifier.predict(
            rain_classifier_X
        )[0]

        rain_probability = rain_classifier.predict_proba(
            rain_classifier_X
        )[0][1]

        rain_amount = rain_amount_model.predict(
            rain_amount_X
        )[0]

        if rain_prediction == 0:

            rain_amount = 0.0

        else:

            rain_amount = max(
                0.0,
                rain_amount
            )

        # ====================================================
        # WIND
        # ====================================================

        wind_X = _features_for_model(
            indexed_history,
            date,
            FEATURES["wind_speed"],
            "wind_speed_model.pkl",
        )

        wind_speed = wind_model.predict(
            wind_X
        )[0]

        wind_speed = max(
            0.0,
            wind_speed
        )

        # ====================================================
        # PRESSURE
        # ====================================================

        pressure_X = _features_for_model(
            indexed_history,
            date,
            FEATURES["pressure"],
            "pressure_model.pkl",
        )

        pressure = pressure_model.predict(
            pressure_X
        )[0]

        # ====================================================
        # RESULT
        # ====================================================

        result = {

            "date": date.strftime(
                "%Y-%m-%d"
            ),

            "temperature": {

                "avg_c": round(
                    float(avg_temp),
                    2
                ),

                "min_c": round(
                    float(min_temp),
                    2
                ),

                "max_c": round(
                    float(max_temp),
                    2
                )
            },

            "rainfall": {

                "rain": bool(
                    rain_prediction
                ),

                "probability": round(
                    float(rain_probability),
                    3
                ),

                "amount_mm": round(
                    float(rain_amount),
                    2
                )
            },

            "wind_speed": round(
                float(wind_speed),
                2
            ),

            "pressure_hpa": round(
                float(pressure),
                2
            )
        }

        # ====================================================
        # ONLY RETURN REQUESTED DATES
        # ====================================================

        if date >= start_date:

            results.append(
                result
            )

        # ====================================================
        # ADD PREDICTION TO HISTORY
        #
        # The predicted values become inputs for the
        # following day's prediction.
        # ====================================================

        new_row = pd.DataFrame([{

            "time": date,

            "tavg": avg_temp,
            "tmin": min_temp,
            "tmax": max_temp,

            "prcp": rain_amount,

            "wspd": wind_speed,

            "pres": pressure
        }])

        history = pd.concat(
            [
                history,
                new_row
            ],
            ignore_index=True
        )

    return results