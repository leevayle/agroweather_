"""
Day-of-year climate averages for Kisii, built once from the
historical dataset. The crop advisor uses these for the months
beyond the short ML forecast, where day-by-day predictions are not
reliable.
"""

from datetime import date, datetime, timedelta, timezone
from threading import Lock
from typing import Dict, List, Optional

import numpy as np
import pandas as pd

from server.config import ML_DATA_PATH, resolve_project_path

# Kenya has no daylight saving, so a fixed UTC+3 offset is exact.
EAT = timezone(timedelta(hours=3))

_lock = Lock()
_clim: Optional[Dict[str, np.ndarray]] = None


def today_eat() -> date:
    return datetime.now(EAT).date()


def _smooth(values: np.ndarray, window: int = 15) -> np.ndarray:
    """Circular moving average over the 366 day-of-year slots."""
    half = window // 2
    padded = np.concatenate([values[-half:], values, values[:half]])
    kernel = np.ones(window) / window
    return np.convolve(padded, kernel, mode="valid")


def _load() -> Dict[str, np.ndarray]:
    global _clim
    with _lock:
        if _clim is not None:
            return _clim

        path = resolve_project_path(ML_DATA_PATH)
        frame = pd.read_csv(path, usecols=["time", "tavg", "tmin", "tmax", "prcp"])
        frame["time"] = pd.to_datetime(frame["time"], errors="coerce")
        frame = frame.dropna(subset=["time"])
        frame["doy"] = frame["time"].dt.dayofyear.clip(upper=366)

        result: Dict[str, np.ndarray] = {}
        for column in ("tavg", "tmin", "tmax", "prcp"):
            by_day = frame.groupby("doy")[column].mean().reindex(range(1, 367))
            by_day = by_day.interpolate(limit_direction="both")
            result[column] = _smooth(by_day.to_numpy(dtype=float))

        _clim = result
        return _clim


def _slot(day: date) -> int:
    return min(day.timetuple().tm_yday, 366) - 1


def daily(day: date) -> Dict[str, float]:
    clim = _load()
    i = _slot(day)
    return {key: float(clim[key][i]) for key in clim}


def cycle_stats(
    start: date,
    days: int,
    forecast_rain: Optional[Dict[str, float]] = None,
) -> Dict[str, float]:
    """
    Average temperature and rainfall for `days` days from `start`.

    `forecast_rain` maps ISO dates to forecast rainfall (mm). Where a
    date is present it replaces the climate average, so the next few
    days use the ML forecast and the rest use history.
    """
    clim = _load()
    forecast_rain = forecast_rain or {}

    temp_sum = 0.0
    rain_total = 0.0
    rain_first_21 = 0.0
    blocks: List[List[float]] = []  # [rain mm, length in days] per 30 days
    for offset in range(days):
        day = start + timedelta(days=offset)
        i = _slot(day)
        rain = forecast_rain.get(day.isoformat(), float(clim["prcp"][i]))
        temp_sum += float(clim["tavg"][i])
        rain_total += rain
        if offset < 21:
            rain_first_21 += rain
        if offset % 30 == 0:
            blocks.append([0.0, 0])
        blocks[-1][0] += rain
        blocks[-1][1] += 1

    return {
        "t": temp_sum / max(days, 1),
        "rain": rain_total,
        "rain21": rain_first_21,
        "blocks": blocks,
    }


def monthly_outlook(start: date, months: int = 6) -> List[dict]:
    """Average temperature and total rain for each of the next months."""
    clim = _load()
    out = []
    year, month = start.year, start.month
    for _ in range(months):
        first = date(year, month, 1)
        nxt = date(year + (month == 12), (month % 12) + 1, 1)
        span = (nxt - first).days
        temps, mins, maxs, rain = [], [], [], 0.0
        for offset in range(span):
            i = _slot(first + timedelta(days=offset))
            temps.append(clim["tavg"][i])
            mins.append(clim["tmin"][i])
            maxs.append(clim["tmax"][i])
            rain += float(clim["prcp"][i])
        out.append(
            {
                "m": first.strftime("%Y-%m"),
                "t": round(float(np.mean(temps)), 1),
                "lo": round(float(np.mean(mins)), 1),
                "hi": round(float(np.mean(maxs)), 1),
                "rain": round(rain),
            }
        )
        year, month = nxt.year, nxt.month
    return out
