import logging
from datetime import date, datetime, timezone
from typing import Literal, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from pymongo.errors import PyMongoError

from server.api.auth import get_current_user
from server.database.mongodb import plantings_collection, users_collection
from server.services.climate_service import today_eat
from server.services.crop_catalog import catalog_list, crop_id, CATALOG

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Plantings"])


class PlantingCreate(BaseModel):
    crop: str = Field(min_length=1, max_length=100)
    planting_date: Optional[date] = None


class PlantingUpdate(BaseModel):
    crop: Optional[str] = Field(default=None, min_length=1, max_length=100)
    planting_date: Optional[date] = None
    status: Optional[Literal["growing", "harvested"]] = None


def _canonical_name(value: str) -> str:
    """Use the catalog spelling for known crops, keep custom names."""
    cid = crop_id(value)
    return CATALOG[cid]["name"] if cid else value.strip()


def _serialize(doc: dict) -> dict:
    planting_date = doc.get("planting_date")
    return {
        "id": str(doc["_id"]),
        "crop": doc.get("crop"),
        "planting_date": planting_date if isinstance(planting_date, str) else None,
        "status": doc.get("status", "growing"),
    }


def _db_unavailable(exc: Exception) -> HTTPException:
    logger.exception("Plantings database error.")
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Your crops are temporarily unavailable. Please try again.",
    )


def sync_user_crops(user_id: ObjectId) -> None:
    """Keep users.crops (used by chat and older screens) in step."""
    names = []
    for doc in plantings_collection.find(
        {"user_id": str(user_id), "status": "growing"}, {"crop": 1}
    ).sort("created_at", 1):
        if doc["crop"] not in names:
            names.append(doc["crop"])
    users_collection.update_one(
        {"_id": user_id},
        {"$set": {"crops": names, "updated_at": datetime.now(timezone.utc)}},
    )


def load_plantings(user) -> list:
    """
    Plantings for a user. Crops saved before planting dates existed
    (users.crops) are turned into undated plantings the first time.
    """
    user_id = str(user["_id"])
    docs = list(plantings_collection.find({"user_id": user_id}).sort("created_at", 1))
    known = {str(d["crop"]).casefold() for d in docs}
    missing = [
        name for name in (user.get("crops") or [])
        if isinstance(name, str) and name.strip() and name.strip().casefold() not in known
    ]
    if missing:
        now = datetime.now(timezone.utc)
        plantings_collection.insert_many(
            [
                {
                    "user_id": user_id,
                    "crop": _canonical_name(name),
                    "planting_date": None,
                    "status": "growing",
                    "created_at": now,
                }
                for name in missing
            ]
        )
        docs = list(plantings_collection.find({"user_id": user_id}).sort("created_at", 1))
    return [_serialize(d) for d in docs]


@router.get("/crops/catalog")
def crop_catalog():
    return {"crops": catalog_list()}


@router.get("/plantings")
def list_plantings(current_user=Depends(get_current_user)):
    try:
        return {"plantings": load_plantings(current_user)}
    except PyMongoError as exc:
        raise _db_unavailable(exc) from exc


@router.post("/plantings", status_code=status.HTTP_201_CREATED)
def add_planting(body: PlantingCreate, current_user=Depends(get_current_user)):
    name = _canonical_name(body.crop)
    if not name:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter a crop name.")
    if body.planting_date and body.planting_date > today_eat():
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "The planting date cannot be in the future. Use the day you planted.",
        )
    user_id = str(current_user["_id"])
    try:
        duplicate = plantings_collection.find_one(
            {
                "user_id": user_id,
                "status": "growing",
                "crop": name,
                "planting_date": body.planting_date.isoformat() if body.planting_date else None,
            }
        )
        if duplicate:
            return {"planting": _serialize(duplicate), "created": False}
        doc = {
            "user_id": user_id,
            "crop": name,
            "planting_date": body.planting_date.isoformat() if body.planting_date else None,
            "status": "growing",
            "created_at": datetime.now(timezone.utc),
        }
        result = plantings_collection.insert_one(doc)
        doc["_id"] = result.inserted_id
        sync_user_crops(current_user["_id"])
    except PyMongoError as exc:
        raise _db_unavailable(exc) from exc
    return {"planting": _serialize(doc), "created": True}


@router.patch("/plantings/{planting_id}")
def update_planting(
    planting_id: str,
    body: PlantingUpdate,
    current_user=Depends(get_current_user),
):
    if not ObjectId.is_valid(planting_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Crop not found.")
    updates = body.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Provide a change.")
    if "planting_date" in updates:
        value = updates["planting_date"]
        if value and value > today_eat():
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "The planting date cannot be in the future. Use the day you planted.",
            )
        updates["planting_date"] = value.isoformat() if value else None
    if "crop" in updates:
        updates["crop"] = _canonical_name(updates["crop"])

    try:
        result = plantings_collection.find_one_and_update(
            {"_id": ObjectId(planting_id), "user_id": str(current_user["_id"])},
            {"$set": {**updates, "updated_at": datetime.now(timezone.utc)}},
            return_document=True,
        )
        if result is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Crop not found.")
        sync_user_crops(current_user["_id"])
    except PyMongoError as exc:
        raise _db_unavailable(exc) from exc
    return {"planting": _serialize(result)}


@router.delete("/plantings/{planting_id}")
def delete_planting(planting_id: str, current_user=Depends(get_current_user)):
    if not ObjectId.is_valid(planting_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Crop not found.")
    try:
        result = plantings_collection.delete_one(
            {"_id": ObjectId(planting_id), "user_id": str(current_user["_id"])}
        )
        if not result.deleted_count:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Crop not found.")
        sync_user_crops(current_user["_id"])
    except PyMongoError as exc:
        raise _db_unavailable(exc) from exc
    return {"deleted": True}
