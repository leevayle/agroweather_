import argparse
import os
import tempfile
from pathlib import Path

import joblib
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor

from ml.model_training import build_training_samples, load_weather_data
from ml.weather_features import FEATURES


PROJECT_ROOT = Path(__file__).resolve().parents[1]
MODEL_FILES = {
    "tavg": "temperature_avg_model.pkl",
    "tmin": "temperature_min_model.pkl",
    "tmax": "temperature_max_model.pkl",
    "rain_classifier": "rain_classifier.pkl",
    "rain_amount": "rainfall_amount_model.pkl",
    "wspd": "wind_speed_model.pkl",
    "pres": "pressure_model.pkl",
}
FEATURE_GROUPS = {
    "tavg": "temperature",
    "tmin": "temperature",
    "tmax": "temperature",
    "rain_classifier": "rainfall",
    "rain_amount": "rainfall",
    "wspd": "wind_speed",
    "pres": "pressure",
}
TARGET_COLUMNS = {
    "tavg": "tavg",
    "tmin": "tmin",
    "tmax": "tmax",
    "rain_classifier": "prcp",
    "rain_amount": "prcp",
    "wspd": "wspd",
    "pres": "pres",
}


def _new_model(role):
    if role == "rain_classifier":
        return RandomForestClassifier(
            n_estimators=300,
            random_state=42,
            n_jobs=-1,
            min_samples_leaf=2,
            class_weight="balanced",
        )
    return RandomForestRegressor(
        n_estimators=300,
        random_state=42,
        n_jobs=-1,
        min_samples_leaf=2,
    )


def _train_models(data, sources):
    models = {}
    for role, target_column in TARGET_COLUMNS.items():
        features = FEATURES[FEATURE_GROUPS[role]]
        samples = build_training_samples(
            data,
            sources,
            features,
            target_column,
        )
        if samples.empty:
            raise ValueError(f"No valid date-aware training samples for {role}.")

        model = _new_model(role)
        target = (
            (samples["target"] > 0).astype(int)
            if role == "rain_classifier"
            else samples["target"]
        )
        if role == "rain_classifier" and target.nunique() != 2:
            raise ValueError("Rainfall training requires both wet and dry days.")

        model.fit(samples[features], target)
        model.n_jobs = 1
        models[role] = model
        print(
            f"Trained {role}: {len(samples)} valid samples "
            f"({samples['source'].value_counts().to_dict()}).",
            flush=True,
        )
    return models


def _save_models(models, output_dir):
    output_dir.parent.mkdir(parents=True, exist_ok=True)
    if output_dir.exists():
        raise FileExistsError(
            f"Refusing to overwrite an existing model directory: {output_dir}"
        )

    with tempfile.TemporaryDirectory(dir=output_dir.parent) as temp_dir:
        staging_dir = Path(temp_dir) / "models"
        staging_dir.mkdir()
        for role, model in models.items():
            joblib.dump(model, staging_dir / MODEL_FILES[role])
        os.replace(staging_dir, output_dir)


def main():
    parser = argparse.ArgumentParser(
        description="Train all Kisii forecast models from the merged dataset."
    )
    parser.add_argument(
        "--data-path",
        type=Path,
        default=PROJECT_ROOT / "ml" / "data" / "kisii_updated.csv",
    )
    parser.add_argument(
        "--continuation-path",
        type=Path,
        default=PROJECT_ROOT / "ml" / "data" / "continuation_dataset.csv",
    )
    parser.add_argument(
        "--output-model-dir",
        type=Path,
        default=PROJECT_ROOT / "ml" / "models" / "kisii_updated",
    )
    args = parser.parse_args()

    data, sources = load_weather_data(args.data_path, args.continuation_path)
    source_counts = {
        source: list(sources.values()).count(source)
        for source in set(sources.values())
    }
    print(
        f"Training from {len(data)} merged rows "
        f"({source_counts}); source values in the continuation are model estimates.",
        flush=True,
    )

    models = _train_models(data, sources)
    _save_models(models, args.output_model_dir)
    print(f"Saved all seven models to {args.output_model_dir}.", flush=True)


if __name__ == "__main__":
    main()
