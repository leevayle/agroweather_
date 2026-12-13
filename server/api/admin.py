import logging
import sys
import time
from threading import Thread
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from pymongo.errors import PyMongoError

from server.api.auth import get_current_user
from server.config import (
    APP_VERSION,
    CONTACT_EMAIL,
    GEMINI_API_KEY,
    GEMINI_MODEL,
    SMTP_HOST,
)
from server.database.mongodb import (
    admin_audit_collection,
    calendar_collection,
    client,
    contact_messages_collection,
    plantings_collection,
    users_collection,
    weather_collection,
)
from server.services import admin_service as svc
from server.services.auth_service import is_admin_user, purge_user, serialize_user
from server.services.forecast_service import generate_forecast_cache, get_cache_status

logger = logging.getLogger(__name__)
_started = time.time()


def require_admin(current_user=Depends(get_current_user)):
    if not is_admin_user(current_user):
        # Same answer as an unknown page, so the area is not advertised.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")
    return current_user


router = APIRouter(prefix="/admin", tags=["Admin"], dependencies=[Depends(require_admin)])


def _db_error(exc: Exception) -> HTTPException:
    logger.exception("Admin database error.")
    return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The database is not answering. Try again.")


def _target(user_id: str) -> dict:
    oid = svc.oid(user_id)
    user = users_collection.find_one({"_id": oid}) if oid else None
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found.")
    return user


# ------------------------------------------------------------ overview

@router.get("/overview")
def overview():
    try:
        return svc.overview()
    except PyMongoError as exc:
        raise _db_error(exc) from exc


# --------------------------------------------------------------- users

@router.get("/users")
def users(
    q: str = Query("", max_length=100),
    status_filter: Literal["all", "active", "suspended", "never"] = Query("all", alias="status"),
    sort: Literal["created", "name", "login", "email"] = "created",
    dir: Literal["asc", "desc"] = "desc",
    page: int = Query(1, ge=1, le=10000),
):
    try:
        return svc.list_users(q, status_filter, sort, dir, page)
    except PyMongoError as exc:
        raise _db_error(exc) from exc


@router.get("/users/{user_id}")
def user(user_id: str):
    try:
        return svc.user_detail(_target(user_id))
    except PyMongoError as exc:
        raise _db_error(exc) from exc


class AdminUserUpdate(BaseModel):
    first_name: Optional[str] = Field(default=None, max_length=80)
    farm_name: Optional[str] = Field(default=None, max_length=120)
    location: Optional[str] = Field(default=None, max_length=120)
    acres: Optional[str] = Field(default=None, max_length=12)
    station_code: Optional[str] = Field(default=None, max_length=64)
    disabled: Optional[bool] = None


@router.patch("/users/{user_id}")
def update_user(user_id: str, body: AdminUserUpdate, admin=Depends(require_admin)):
    target = _target(user_id)
    raw = body.model_dump(exclude_unset=True)
    changes = {}
    for key, value in raw.items():
        changes[key] = value if key == "disabled" else (value or "").strip()
    if not changes:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Provide a change.")
    if "first_name" in changes and not changes["first_name"]:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "First name cannot be empty.")
    if changes.get("acres"):
        try:
            ok = 0 < float(changes["acres"]) <= 100000
        except ValueError:
            ok = False
        if not ok:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Farm size must be a number of acres.")
    if "station_code" in changes:
        import re
        if changes["station_code"] and not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", changes["station_code"]):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Station code can use letters, numbers, hyphens and underscores.")
        changes["station_code"] = changes["station_code"] or None
    if changes.get("disabled") and (str(target["_id"]) == str(admin["_id"]) or is_admin_user(target)):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Admin accounts cannot be suspended.")

    try:
        changes["updated_at"] = svc.now()
        users_collection.update_one({"_id": target["_id"]}, {"$set": changes})
        shown = ", ".join(k for k in changes if k != "updated_at")
        if "disabled" in changes:
            svc.log_action(admin, "suspended user" if changes["disabled"] else "reinstated user", target=target["email"])
        if set(changes) - {"disabled", "updated_at"}:
            svc.log_action(admin, "edited user", target=target["email"], detail=shown)
        return svc.user_detail(users_collection.find_one({"_id": target["_id"]}))
    except PyMongoError as exc:
        raise _db_error(exc) from exc


@router.post("/users/{user_id}/reset-password")
def reset_password(user_id: str, admin=Depends(require_admin)):
    target = _target(user_id)
    if is_admin_user(target):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Admins change their own password from the Account page.")
    try:
        password = svc.new_temporary_password(target)
        svc.log_action(admin, "reset password", target=target["email"])
    except PyMongoError as exc:
        raise _db_error(exc) from exc
    return {"temporary_password": password}


class ConfirmEmail(BaseModel):
    email: str


@router.post("/users/{user_id}/delete")
def delete_user(user_id: str, body: ConfirmEmail, admin=Depends(require_admin)):
    target = _target(user_id)
    if str(target["_id"]) == str(admin["_id"]) or is_admin_user(target):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Admin accounts cannot be deleted here.")
    if body.email.strip().lower() != target["email"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The email you typed does not match this account.")
    try:
        counts = purge_user(target)
        svc.log_action(admin, "deleted user", target=target["email"], detail=f"{counts['plantings']} crops, {counts['calendar_tasks']} tasks")
    except PyMongoError as exc:
        raise _db_error(exc) from exc
    return {"deleted": True, **counts}


# ------------------------------------------------------------ messages

@router.get("/messages")
def messages(
    status_filter: Literal["all", "new", "handled"] = Query("new", alias="status"),
    page: int = Query(1, ge=1, le=10000),
):
    try:
        return svc.list_messages(status_filter, page)
    except PyMongoError as exc:
        raise _db_error(exc) from exc


class MessageUpdate(BaseModel):
    handled: bool


@router.patch("/messages/{message_id}")
def update_message(message_id: str, body: MessageUpdate, admin=Depends(require_admin)):
    oid = svc.oid(message_id)
    if not oid:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found.")
    try:
        result = contact_messages_collection.update_one(
            {"_id": oid},
            {"$set": {"handled": body.handled, "handled_by": admin["email"] if body.handled else None, "handled_at": svc.now()}},
        )
    except PyMongoError as exc:
        raise _db_error(exc) from exc
    if not result.matched_count:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found.")
    return {"handled": body.handled}


@router.delete("/messages/{message_id}")
def delete_message(message_id: str, admin=Depends(require_admin)):
    oid = svc.oid(message_id)
    try:
        result = contact_messages_collection.delete_one({"_id": oid}) if oid else None
    except PyMongoError as exc:
        raise _db_error(exc) from exc
    if not result or not result.deleted_count:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found.")
    svc.log_action(admin, "deleted message", target=message_id)
    return {"deleted": True}


# ------------------------------------------------------------ stations

@router.get("/stations")
def stations():
    try:
        return {"stations": svc.stations()}
    except PyMongoError as exc:
        raise _db_error(exc) from exc


# -------------------------------------------------------------- system

_refreshing = {"running": False}


@router.get("/system")
def system(request: Request):
    started = time.perf_counter()
    mongo = "online"
    try:
        client.admin.command("ping")
    except Exception:
        mongo = "offline"
    ping_ms = round((time.perf_counter() - started) * 1000)
    mqtt = getattr(request.app.state, "mqtt_subscriber", None)

    counts = {}
    if mongo == "online":
        try:
            counts = {
                "users": users_collection.estimated_document_count(),
                "plantings": plantings_collection.estimated_document_count(),
                "calendar_tasks": calendar_collection.estimated_document_count(),
                "weather_readings": weather_collection.estimated_document_count(),
                "contact_messages": contact_messages_collection.estimated_document_count(),
                "audit_entries": admin_audit_collection.estimated_document_count(),
            }
        except PyMongoError:
            counts = {}

    return {
        "api": {"version": APP_VERSION, "uptime_seconds": round(time.time() - _started), "python": sys.version.split()[0]},
        "mongodb": {"status": mongo, "ping_ms": ping_ms},
        "mqtt": {"connected": bool(mqtt and mqtt.running)},
        "forecast": {**get_cache_status(), "refreshing": _refreshing["running"]},
        "services": {
            "gemini": bool(GEMINI_API_KEY),
            "gemini_model": GEMINI_MODEL,
            "email": bool(SMTP_HOST and CONTACT_EMAIL),
        },
        "counts": counts,
    }


@router.post("/system/forecast/refresh", status_code=status.HTTP_202_ACCEPTED)
def refresh_forecast(admin=Depends(require_admin)):
    if _refreshing["running"]:
        raise HTTPException(status.HTTP_409_CONFLICT, "A forecast refresh is already running.")

    def work():
        try:
            generate_forecast_cache()
        except Exception:
            logger.exception("Manual forecast refresh failed.")
        finally:
            _refreshing["running"] = False

    _refreshing["running"] = True
    Thread(target=work, name="forecast-refresh", daemon=True).start()
    svc.log_action(admin, "refreshed forecast")
    return {"started": True}


# --------------------------------------------------------------- audit

@router.get("/audit")
def audit(page: int = Query(1, ge=1, le=10000)):
    try:
        return svc.list_audit(page)
    except PyMongoError as exc:
        raise _db_error(exc) from exc
