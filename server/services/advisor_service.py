"""
Crop advisor.

Two layers keep this fast:

1. `build_plan` ranks crops locally from the ML forecast, the
   historical climate and the farmer's plantings. It needs no AI and
   returns in milliseconds.
2. `generate_notes` asks Gemini for one short tip per crop, using a
   very small text context, and caches the answer. The page shows the
   plan first and the tips fill in when they arrive.
"""

import hashlib
import logging
import threading
import time
from datetime import date, timedelta
from typing import Dict, List, Optional

from server.services import climate_service
from server.services.crop_catalog import (
    AVOID,
    CATALOG,
    COMPANIONS,
    FAST_DAYS,
    ROTATION,
    crop_id,
)

logger = logging.getLogger(__name__)

MIN_SHOW_SCORE = 50
PLANT_NOW_LIMIT = 6
FAST_LIMIT = 4
CALENDAR_MONTHS = 6
CALENDAR_TOP = 4

_stats_cache: Dict[tuple, dict] = {}


# ============================================================
# SCORING
# ============================================================

def _band(value: float, ideal: tuple, limit: tuple) -> float:
    lo, hi = ideal
    lim_lo, lim_hi = limit
    if lo <= value <= hi:
        return 1.0
    if value < lo:
        return max(0.0, (value - lim_lo) / (lo - lim_lo)) if lo > lim_lo else 0.0
    return max(0.0, (lim_hi - value) / (lim_hi - hi)) if lim_hi > hi else 0.0


def _rain_fit(total: float, need: tuple) -> float:
    lo, hi = need
    if lo <= total <= hi:
        return 1.0
    if total < lo:
        return max(0.0, total / lo)
    return max(0.0, 1.0 - 0.5 * (total - hi) / hi)


def _continuity(cycle: dict, crop: dict) -> tuple:
    """
    How evenly the rain is spread over the growing period.

    A season can have enough rain in total and still fail because of a
    dry month in the middle. Each 30-day block is compared with what the
    crop needs per month; the last fifth of the cycle (ripening and
    drying) is allowed to be dry.
    Returns (0..1, description of the driest block or None).
    """
    days = crop["days"]
    monthly_need = max(40.0, crop["rain"][0] / (days / 30.0) * 0.85)
    total_weight = 0.0
    weighted = 0.0
    worst = None
    position = 0
    for rain, length in cycle["blocks"]:
        midpoint = position + length / 2
        position += length
        if midpoint > days * 0.8:
            fit = 1.0
        else:
            fit = min(1.0, (rain * 30.0 / length) / monthly_need)
            if worst is None or fit < worst[0]:
                worst = (fit, round(rain * 30.0 / length), position - length)
        weighted += fit * length
        total_weight += length
    value = weighted / total_weight if total_weight else 0.0
    note = None
    if worst and worst[0] < 0.6:
        note = f"Dry spell around day {worst[2]}: about {worst[1]} mm in a month"
    return value, note


def _stats(start: date, days: int, forecast_rain: Dict[str, float], key: str) -> dict:
    cache_key = (start, days, key)
    hit = _stats_cache.get(cache_key)
    if hit is None:
        if len(_stats_cache) > 4000:
            _stats_cache.clear()
        hit = climate_service.cycle_stats(start, days, forecast_rain)
        _stats_cache[cache_key] = hit
    return hit


def score_crop(crop: dict, start: date, forecast_rain: Dict[str, float], fkey: str) -> dict:
    days = crop["days"]
    cycle = _stats(start, days, forecast_rain, fkey)
    tail = _stats(start + timedelta(days=max(days - 21, 0)), 21, {}, "none")

    temp_fit = _band(cycle["t"], crop["ideal_t"], crop["limit_t"])
    rain_fit = _rain_fit(cycle["rain"], crop["rain"])
    spread_fit, dry_note = _continuity(cycle, crop)
    start_fit = min(1.0, cycle["rain21"] / 50.0)

    score = (
        0.30 * temp_fit
        + 0.20 * rain_fit
        + 0.30 * spread_fit
        + 0.20 * start_fit
    )

    score = max(score, 0.0) ** 1.4

    wet_harvest = crop["cat"] in ("cereal", "legume", "oilseed") and tail["rain"] > 120
    if wet_harvest:
        score -= 0.08

    reasons = [
        f"{round(cycle['rain'])} mm of rain over {days} days "
        f"(needs {crop['rain'][0]} to {crop['rain'][1]})",
        f"Average {cycle['t']:.0f}°C (best {crop['ideal_t'][0]} to {crop['ideal_t'][1]}°C)",
    ]
    if cycle["rain21"] < 25:
        reasons.append(f"Dry start: only {round(cycle['rain21'])} mm in the first 3 weeks")
    if dry_note:
        reasons.append(dry_note)
    if wet_harvest:
        reasons.append("Harvest falls in a wet spell, plan drying and storage")

    return {
        "id": crop["id"],
        "name": crop["name"],
        "cat": crop["cat"],
        "score": max(0, round(score * 100)),
        "days": days,
        "harvest": (start + timedelta(days=days)).isoformat(),
        "fast": days <= FAST_DAYS,
        "why": reasons[:3],
    }


def _rank(
    start: date,
    forecast_rain: Dict[str, float],
    fkey: str,
    exclude: set,
    only: Optional[List[str]] = None,
) -> List[dict]:
    ids = only if only is not None else list(CATALOG)
    ranked = []
    for cid in ids:
        crop = CATALOG.get(cid)
        if not crop or crop["perennial"] or cid in exclude:
            continue
        ranked.append(score_crop(crop, start, forecast_rain, fkey))
    ranked.sort(key=lambda item: (-item["score"], item["days"]))
    return ranked


# ============================================================
# PLAN
# ============================================================

def _month_label(rain: float) -> str:
    if rain >= 150:
        return "wet"
    if rain >= 90:
        return "mixed"
    return "dry"


def _forecast_rain_map(forecast: List[dict]) -> Dict[str, float]:
    result = {}
    for item in forecast or []:
        day = str(item.get("date", ""))[:10]
        amount = (item.get("rainfall") or {}).get("amount_mm")
        if day and amount is not None:
            result[day] = float(amount)
    return result


def build_plan(
    plantings: List[dict],
    forecast: List[dict],
    today: Optional[date] = None,
) -> dict:
    today = today or climate_service.today_eat()
    forecast_rain = _forecast_rain_map(forecast)
    fkey = hashlib.md5(repr(sorted(forecast_rain.items())).encode()).hexdigest()[:8]

    active = [p for p in plantings if p.get("status", "growing") == "growing"]
    growing_ids = {crop_id(p["crop"]) for p in active if crop_id(p["crop"])}

    # Crops to start now, best first
    ranked_now = _rank(today, forecast_rain, fkey, growing_ids)
    good_now = [item for item in ranked_now if item["score"] >= MIN_SHOW_SCORE]
    plant_now = good_now[:PLANT_NOW_LIMIT]
    fast = [item for item in good_now if item["fast"]][:FAST_LIMIT]

    # Companions for what is already in the ground
    alongside = []
    for planting in active:
        main_id = crop_id(planting["crop"])
        main = CATALOG.get(main_id) if main_id else None
        entry = {
            "planting": planting["id"],
            "with": planting["crop"],
            "planted": planting.get("planting_date"),
            "age": None,
            "picks": [],
            "avoid": [CATALOG[a]["name"] for a in AVOID.get(main_id, []) if a in CATALOG],
            "needs_date": False,
            "unknown": main is None,
        }
        if main is None:
            alongside.append(entry)
            continue
        if not planting.get("planting_date"):
            entry["needs_date"] = True
            alongside.append(entry)
            continue

        planted = date.fromisoformat(planting["planting_date"])
        age = (today - planted).days
        entry["age"] = max(age, 0)
        remaining = 10**6 if main["perennial"] else main["days"] - age

        options = []
        for companion_id, (note, max_age) in COMPANIONS.get(main_id, {}).items():
            companion = CATALOG.get(companion_id)
            if not companion or companion_id in growing_ids:
                continue
            if age > max_age or age < 0:
                continue
            if not main["perennial"] and companion["days"] > remaining + 14:
                continue
            scored = score_crop(companion, today, forecast_rain, fkey) if not companion["perennial"] else None
            if scored is None:
                scored = {
                    "id": companion["id"], "name": companion["name"], "cat": companion["cat"],
                    "score": 60, "days": companion["days"],
                    "harvest": (today + timedelta(days=companion["days"])).isoformat(),
                    "fast": False, "why": [],
                }
            if scored["score"] < 45:
                continue
            until = None
            if max_age < 9999:
                until = (today + timedelta(days=max_age - age)).isoformat()
            options.append({**scored, "note": note, "until": until})

        options.sort(key=lambda o: -o["score"])
        entry["picks"] = options[:3]
        alongside.append(entry)

    # What to grow after each harvest
    after = []
    for planting in active:
        main_id = crop_id(planting["crop"])
        main = CATALOG.get(main_id) if main_id else None
        if not main or main["perennial"] or not planting.get("planting_date"):
            continue
        ready = date.fromisoformat(planting["planting_date"]) + timedelta(days=main["days"])
        left = (ready - today).days
        if left > 150:
            continue
        sow = max(ready, today)
        picks = _rank(sow, forecast_rain if sow == today else {}, fkey, {main_id}, ROTATION.get(main["cat"]))
        picks = [p for p in picks if p["score"] >= MIN_SHOW_SCORE][:3]
        after.append(
            {
                "from": planting["crop"],
                "ready": ready.isoformat(),
                "days_left": left,
                "picks": [{k: p[k] for k in ("id", "name", "score", "days")} for p in picks],
            }
        )
    after.sort(key=lambda a: a["ready"])

    # Best crops to start in each of the coming months
    calendar = []
    year, month = today.year, today.month
    for index in range(CALENDAR_MONTHS):
        first = date(year, month, 1)
        start = today if index == 0 else first
        ranked = _rank(start, forecast_rain if index == 0 else {}, fkey if index == 0 else "none", set())
        top = [
            {"id": r["id"], "name": r["name"], "score": r["score"], "days": r["days"]}
            for r in ranked
            if r["score"] >= 60
        ][:CALENDAR_TOP]
        calendar.append({"m": first.strftime("%Y-%m"), "d": start.isoformat(), "top": top})
        year, month = (year + (month == 12)), (month % 12) + 1

    outlook = climate_service.monthly_outlook(today, CALENDAR_MONTHS)
    for row in outlook:
        row["w"] = _month_label(row["rain"])

    return {
        "date": today.isoformat(),
        "outlook": outlook,
        "plant_now": plant_now,
        "fast": fast,
        "alongside": alongside,
        "after": after,
        "calendar": calendar,
        "basis": "ML forecast for the next days, then 10-year Kisii averages",
    }


# ============================================================
# COMPACT AI CONTEXT
# ============================================================

def _wx_line(weather: Optional[dict]) -> str:
    if not weather or weather.get("temperature_c") is None:
        return "Now: no station reading"
    parts = [f"{weather['temperature_c']:.0f}C"]
    if weather.get("humidity_percent") is not None:
        parts.append(f"{weather['humidity_percent']:.0f}%rh")
    if weather.get("rain_status"):
        parts.append(str(weather["rain_status"]))
    return "Now: " + " ".join(parts)


def ai_context(plan: dict, plantings: List[dict], weather: Optional[dict], forecast: List[dict]) -> str:
    lines = [f"Kisii highlands Kenya. Today {plan['date']}.", _wx_line(weather)]

    days = []
    for item in (forecast or [])[:7]:
        temp = item.get("temperature") or {}
        rain = item.get("rainfall") or {}
        days.append(
            f"{str(item.get('date'))[5:10]} {temp.get('min_c', 0):.0f}-{temp.get('max_c', 0):.0f}C "
            f"{rain.get('amount_mm', 0):.0f}mm"
        )
    if days:
        lines.append("Next days: " + "; ".join(days))

    lines.append(
        "Months (avg C/rain mm): "
        + "; ".join(f"{o['m'][5:]} {o['t']:.0f}/{o['rain']}" for o in plan["outlook"])
    )

    grown = []
    for p in plantings:
        if p.get("status", "growing") != "growing":
            continue
        age = ""
        if p.get("planting_date"):
            age = f" {(date.fromisoformat(plan['date']) - date.fromisoformat(p['planting_date'])).days}d"
        grown.append(f"{p['crop']}{age}")
    lines.append("Growing: " + (", ".join(grown) if grown else "nothing yet"))

    lines.append(
        "Plant now: "
        + ", ".join(f"{c['id']} {c['score']}" for c in plan["plant_now"])
    )
    if plan["fast"]:
        lines.append("Fast: " + ", ".join(f"{c['id']} {c['days']}d" for c in plan["fast"]))
    for entry in plan["alongside"]:
        if entry["picks"]:
            lines.append(
                f"Beside {entry['with']}: " + ", ".join(p["id"] for p in entry["picks"])
            )
    return "\n".join(lines)


def note_ids(plan: dict) -> List[str]:
    seen: List[str] = []
    for group in (plan["plant_now"], plan["fast"]):
        for item in group:
            if item["id"] not in seen:
                seen.append(item["id"])
    for entry in plan["alongside"]:
        for item in entry["picks"]:
            if item["id"] not in seen:
                seen.append(item["id"])
    return seen[:10]


# ============================================================
# AI NOTES (small prompt, small answer, cached)
# ============================================================

NOTES_SYSTEM = (
    "You advise small-scale farmers in Kisii, Kenya. Use only the data "
    "given. Plain words, no markdown. First line: H|one sentence on the "
    "coming weeks (max 25 words). Then one line per crop id listed after "
    "'Ids:' in the form id|tip (max 18 words): why it suits this farm now "
    "or what to watch. No other text."
)

_notes_cache: Dict[str, tuple] = {}
_notes_lock = threading.Lock()
NOTES_TTL_SECONDS = 6 * 3600


def _parse_notes(text: str, allowed: List[str]) -> dict:
    tips: Dict[str, str] = {}
    headline = ""
    for raw in text.splitlines():
        line = raw.strip().strip("`")
        if "|" not in line:
            continue
        key, _, value = line.partition("|")
        key, value = key.strip().lower(), value.strip()
        if not value:
            continue
        if key == "h":
            headline = value[:220]
        elif key in allowed:
            tips[key] = value[:200]
    return {"headline": headline, "tips": tips}


def generate_notes(user_id: str, plan: dict, plantings: List[dict], weather, forecast) -> dict:
    """Returns {"headline", "tips", "cached"}. Raises provider errors."""
    from server.services.chat_service import generate_text

    ids = note_ids(plan)
    if not ids:
        return {"headline": "", "tips": {}, "cached": True}

    context = ai_context(plan, plantings, weather, forecast)
    prompt = f"{context}\nIds: {', '.join(ids)}"
    key = f"{user_id}:{hashlib.md5(prompt.encode()).hexdigest()}"

    with _notes_lock:
        hit = _notes_cache.get(key)
        if hit and hit[0] > time.time():
            return {**hit[1], "cached": True}

    text = generate_text(
        NOTES_SYSTEM,
        prompt,
        max_tokens=420,
        farm_context={
            "farm": {
                "location": "Kisii County, Kenya",
                "crops": [planting["crop"] for planting in plantings],
            },
            "current_weather": weather,
            "forecast_next_7_days": forecast,
            "plantings": plantings,
        },
    )
    notes = _parse_notes(text, ids)
    if not notes["tips"] and not notes["headline"]:
        raise ValueError("empty notes")

    with _notes_lock:
        if len(_notes_cache) > 500:
            _notes_cache.clear()
        _notes_cache[key] = (time.time() + NOTES_TTL_SECONDS, notes)
    return {**notes, "cached": False}
