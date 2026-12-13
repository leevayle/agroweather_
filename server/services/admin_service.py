"""Queries and actions behind the admin area."""

import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from bson import ObjectId

from server.database.mongodb import (
    admin_audit_collection,
    calendar_collection,
    contact_messages_collection,
    plantings_collection,
    stations_collection,
    users_collection,
    weather_collection,
)
from server.services.auth_service import hash_password, is_admin_user
from server.services.weather_service import DEFAULT_STATION_ID, is_station_online

PAGE_SIZE = 25
_TEMP_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: Any) -> Optional[str]:
    """ISO string with an explicit UTC marker (MongoDB returns naive UTC)."""
    if not isinstance(value, datetime):
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def oid(value: str) -> Optional[ObjectId]:
    return ObjectId(value) if ObjectId.is_valid(value) else None


# ---------------------------------------------------------------- audit

def log_action(admin: Dict[str, Any], action: str, *, target: str = "", detail: str = "") -> None:
    try:
        admin_audit_collection.insert_one(
            {
                "admin": admin.get("email"),
                "action": action,
                "target": target,
                "detail": detail,
                "created_at": now(),
            }
        )
    except Exception:
        # Never block an action because the log could not be written.
        pass


def list_audit(page: int) -> Dict[str, Any]:
    total = admin_audit_collection.count_documents({})
    docs = (
        admin_audit_collection.find({})
        .sort("created_at", -1)
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
    )
    return {
        "entries": [
            {
                "id": str(d["_id"]),
                "admin": d.get("admin"),
                "action": d.get("action"),
                "target": d.get("target"),
                "detail": d.get("detail"),
                "at": iso(d.get("created_at")),
            }
            for d in docs
        ],
        **_paging(total, page),
    }


def _paging(total: int, page: int) -> Dict[str, int]:
    return {"total": total, "page": page, "pages": max(1, -(-total // PAGE_SIZE)), "page_size": PAGE_SIZE}


# ------------------------------------------------------------- overview

def overview() -> Dict[str, Any]:
    t = now()
    d7, d30 = t - timedelta(days=7), t - timedelta(days=30)

    recent = users_collection.find({"created_at": {"$gte": d30}}, {"created_at": 1}).limit(5000)
    per_day: Dict[str, int] = {}
    for u in recent:
        created = u["created_at"]
        key = (created if created.tzinfo else created.replace(tzinfo=timezone.utc)).date().isoformat()
        per_day[key] = per_day.get(key, 0) + 1
    signups = []
    for i in range(29, -1, -1):
        day = (t - timedelta(days=i)).date().isoformat()
        signups.append({"date": day, "count": per_day.get(day, 0)})

    top_crops = [
        {"crop": r["_id"], "count": r["n"]}
        for r in plantings_collection.aggregate(
            [{"$match": {"status": "growing"}}, {"$group": {"_id": "$crop", "n": {"$sum": 1}}}, {"$sort": {"n": -1}}, {"$limit": 8}]
        )
    ]
    top_places = [
        {"place": r["_id"], "count": r["n"]}
        for r in users_collection.aggregate(
            [
                {"$match": {"location": {"$nin": ["", None]}}},
                {"$group": {"_id": "$location", "n": {"$sum": 1}}},
                {"$sort": {"n": -1}},
                {"$limit": 6},
            ]
        )
    ]

    last = weather_collection.find_one({}, sort=[("timestamp", -1)], projection={"timestamp": 1, "station_id": 1})
    stations = list(stations_collection.find({}, {"station_id": 1, "last_seen": 1}))

    return {
        "totals": {
            "users": users_collection.count_documents({}),
            "new_7d": users_collection.count_documents({"created_at": {"$gte": d7}}),
            "new_30d": users_collection.count_documents({"created_at": {"$gte": d30}}),
            "active_7d": users_collection.count_documents({"last_login_at": {"$gte": d7}}),
            "suspended": users_collection.count_documents({"disabled": True}),
            "growing": plantings_collection.count_documents({"status": "growing"}),
            "tasks_open": calendar_collection.count_documents({"status": {"$ne": "completed"}}),
            "messages_new": contact_messages_collection.count_documents({"handled": {"$ne": True}}),
            "stations": len(stations),
            "stations_online": sum(1 for s in stations if is_station_online(s.get("last_seen"))),
        },
        "signups": signups,
        "top_crops": top_crops,
        "top_places": top_places,
        "last_reading": {"at": iso(last.get("timestamp")), "station": last.get("station_id")} if last else None,
    }


# ---------------------------------------------------------------- users

def _user_row(u: Dict[str, Any], counts: Dict[str, Dict[str, int]]) -> Dict[str, Any]:
    uid = str(u["_id"])
    return {
        "id": uid,
        "email": u.get("email"),
        "first_name": u.get("first_name"),
        "farm_name": u.get("farm_name") or "",
        "location": u.get("location") or "",
        "acres": u.get("acres") or "",
        "station_code": u.get("station_code"),
        "created_at": iso(u.get("created_at")),
        "last_login_at": iso(u.get("last_login_at")),
        "disabled": bool(u.get("disabled")),
        "is_admin": is_admin_user(u),
        "crops": counts["crops"].get(uid, 0),
        "tasks": counts["tasks"].get(uid, 0),
    }


def _counts(ids: List[str]) -> Dict[str, Dict[str, int]]:
    def grouped(collection, match):
        return {
            r["_id"]: r["n"]
            for r in collection.aggregate(
                [{"$match": {"user_id": {"$in": ids}, **match}}, {"$group": {"_id": "$user_id", "n": {"$sum": 1}}}]
            )
        }

    return {
        "crops": grouped(plantings_collection, {"status": "growing"}),
        "tasks": grouped(calendar_collection, {}),
    }


SORTS = {"created": "created_at", "name": "first_name", "login": "last_login_at", "email": "email"}


def list_users(q: str, status: str, sort: str, direction: str, page: int) -> Dict[str, Any]:
    query: Dict[str, Any] = {}
    text = q.strip()
    if text:
        pattern = {"$regex": re.escape(text), "$options": "i"}
        query["$or"] = [{"email": pattern}, {"first_name": pattern}, {"farm_name": pattern}, {"location": pattern}]
    if status == "suspended":
        query["disabled"] = True
    elif status == "active":
        query["last_login_at"] = {"$gte": now() - timedelta(days=7)}
    elif status == "never":
        query["last_login_at"] = {"$exists": False}

    field = SORTS.get(sort, "created_at")
    order = 1 if direction == "asc" else -1
    total = users_collection.count_documents(query)
    docs = list(
        users_collection.find(query, {"password_hash": 0})
        .sort([(field, order), ("_id", order)])
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
    )
    counts = _counts([str(d["_id"]) for d in docs])
    return {"users": [_user_row(d, counts) for d in docs], **_paging(total, page)}


def user_detail(user: Dict[str, Any]) -> Dict[str, Any]:
    uid = str(user["_id"])
    plantings = [
        {
            "id": str(p["_id"]),
            "crop": p.get("crop"),
            "planting_date": p.get("planting_date"),
            "status": p.get("status", "growing"),
        }
        for p in plantings_collection.find({"user_id": uid}).sort("created_at", 1).limit(200)
    ]
    tasks = [
        {
            "id": str(t["_id"]),
            "activity": t.get("activity"),
            "crop": t.get("crop"),
            "date": t.get("date"),
            "status": t.get("status", "planned"),
        }
        for t in calendar_collection.find({"user_id": uid}).sort("date", 1).limit(100)
    ]
    counts = _counts([uid])
    return {"user": _user_row(user, counts), "plantings": plantings, "tasks": tasks}


def new_temporary_password(user: Dict[str, Any]) -> str:
    password = "".join(secrets.choice(_TEMP_ALPHABET) for _ in range(10))
    users_collection.update_one(
        {"_id": user["_id"]},
        {"$set": {"password_hash": hash_password(password), "updated_at": now()}},
    )
    return password


# ------------------------------------------------------------- messages

def list_messages(status: str, page: int) -> Dict[str, Any]:
    query: Dict[str, Any] = {}
    if status == "new":
        query["handled"] = {"$ne": True}
    elif status == "handled":
        query["handled"] = True
    total = contact_messages_collection.count_documents(query)
    docs = (
        contact_messages_collection.find(query)
        .sort("created_at", -1)
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
    )
    return {
        "messages": [
            {
                "id": str(m["_id"]),
                "name": m.get("name"),
                "email": m.get("email"),
                "phone": m.get("phone") or "",
                "message": m.get("message"),
                "handled": bool(m.get("handled")),
                "handled_by": m.get("handled_by"),
                "at": iso(m.get("created_at")),
            }
            for m in docs
        ],
        "new_count": contact_messages_collection.count_documents({"handled": {"$ne": True}}),
        **_paging(total, page),
    }


# ------------------------------------------------------------- stations

def stations() -> List[Dict[str, Any]]:
    since = now() - timedelta(hours=24)
    out = []
    known = set()
    for s in stations_collection.find({}).sort("station_id", 1):
        sid = s["station_id"]
        known.add(sid)
        latest = weather_collection.find_one({"station_id": sid}, sort=[("timestamp", -1)])
        assigned = users_collection.count_documents(
            {"station_code": sid} if sid != DEFAULT_STATION_ID
            else {"$or": [{"station_code": sid}, {"station_code": None}, {"station_code": ""}]}
        )
        out.append(
            {
                "station_id": sid,
                "name": s.get("name") or sid,
                "online": is_station_online(s.get("last_seen")),
                "last_seen": iso(s.get("last_seen")),
                "readings_24h": weather_collection.count_documents({"station_id": sid, "timestamp": {"$gte": since}}),
                "readings_total": weather_collection.count_documents({"station_id": sid}),
                "users": assigned,
                "unknown": False,
                "latest": {
                    "temperature_c": latest.get("temperature_c"),
                    "humidity_percent": latest.get("humidity_percent"),
                    "rainfall_mm": latest.get("rainfall_mm"),
                    "battery": None,
                } if latest else None,
            }
        )
    # Codes farmers typed that no station has ever reported under
    for code in users_collection.distinct("station_code"):
        if code and code not in known:
            out.append(
                {
                    "station_id": code, "name": code, "online": False, "last_seen": None,
                    "readings_24h": 0, "readings_total": 0,
                    "users": users_collection.count_documents({"station_code": code}),
                    "unknown": True, "latest": None,
                }
            )
    return out
