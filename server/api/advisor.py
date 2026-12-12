import logging
import time
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pymongo.errors import PyMongoError

from server.api.auth import get_current_user
from server.api.plantings import load_plantings
from server.config import GEMINI_API_KEY
from server.services.advisor_service import build_plan, generate_notes
from server.services.chat_service import ChatConfigurationError, ChatProviderError
from server.services.climate_service import today_eat
from server.services.forecast_service import get_cache_status, get_cached_forecast
from server.services.weather_service import get_current_weather
from server.services.log_notifications import log_once

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/advisor", tags=["Crop Advisor"])

_PLAN_TTL = 300
_plan_cache: dict = {}


def _forecast_for_week() -> list:
    cache = get_cache_status()
    if not cache["ready"]:
        return []
    today = today_eat()
    from datetime import date as _date

    start = max(today, _date.fromisoformat(cache["start_date"]))
    end = min(today + timedelta(days=6), _date.fromisoformat(cache["end_date"]))
    if start > end:
        return []
    return get_cached_forecast(start, end) or []


def _plan_for(user) -> tuple:
    """Returns (plan, plantings, weather, forecast); plan cached 5 minutes."""
    user_id = str(user["_id"])
    plantings = load_plantings(user)
    forecast = _forecast_for_week()
    fingerprint = (
        today_eat().isoformat(),
        tuple((p["crop"], p["planting_date"], p["status"]) for p in plantings),
        len(forecast),
        forecast[0].get("date") if forecast else None,
    )
    hit = _plan_cache.get(user_id)
    if hit and hit[0] == fingerprint and hit[1] > time.time():
        plan = hit[2]
    else:
        plan = build_plan(plantings, forecast)
        if len(_plan_cache) > 300:
            _plan_cache.clear()
        _plan_cache[user_id] = (fingerprint, time.time() + _PLAN_TTL, plan)

    try:
        weather = get_current_weather(user.get("station_code"))
    except PyMongoError:
        weather = None
    return plan, plantings, weather, forecast


@router.get("/plan")
def advisor_plan(response: Response, current_user=Depends(get_current_user)):
    """Instant, rule-based recommendations. No AI call."""
    try:
        plan, plantings, _, forecast = _plan_for(current_user)
    except PyMongoError as exc:
        logger.exception("Could not load plantings for the advisor.")
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Recommendations are temporarily unavailable. Please try again.",
        ) from exc
    response.headers["Cache-Control"] = "private, max-age=120"
    return {
        **plan,
        "plantings": plantings,
        "forecast_ready": bool(forecast),
        "ai": bool(GEMINI_API_KEY),
    }


@router.get("/notes")
def advisor_notes(current_user=Depends(get_current_user)):
    """Short AI tips for the crops in the plan. Cached for 6 hours."""
    if not GEMINI_API_KEY:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "AI tips are not configured on the server.",
        )
    try:
        plan, plantings, weather, forecast = _plan_for(current_user)
        return generate_notes(str(current_user["_id"]), plan, plantings, weather, forecast)
    except PyMongoError as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Recommendations are temporarily unavailable. Please try again.",
        ) from exc
    except ChatConfigurationError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "AI tips are unavailable.") from exc
    except ChatProviderError as exc:
        log_once(
            logger,
            "advisor-notes-provider",
            logging.WARNING,
            "Advisor notes failed (%s): %s",
            exc.status_code,
            exc.diagnostic,
        )
        raise HTTPException(exc.status_code, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "The AI returned nothing usable. Try again in a moment.",
        ) from exc
