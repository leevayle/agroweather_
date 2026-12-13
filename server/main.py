from contextlib import asynccontextmanager
from datetime import datetime, timezone
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from server.api.forecast import router as forecast_router
from server.api.weather import router as weather_router

from server.config import (
    APP_NAME,
    APP_VERSION,
    CORS_ORIGINS,
    CORS_ORIGIN_REGEX,
)

from server.database.mongodb import test_connection

from server.mqtt.subscriber import MQTTSubscriber

from server.services.forecast_service import (
    initialize_forecast_cache,
)

from server.api.auth import router as auth_router
from server.api.calendar import router as calendar_router
from server.api.contact import router as contact_router
from server.api.chat import router as chat_router
from server.api.plantings import router as plantings_router
from server.api.advisor import router as advisor_router
from server.api.admin import router as admin_router



# ============================================================
# MQTT
# ============================================================

mqtt_subscriber = MQTTSubscriber()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    datefmt="%H:%M:%S",
)
logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
logging.getLogger("uvicorn.error").setLevel(logging.INFO)
logging.getLogger("watchfiles").setLevel(logging.WARNING)

logger = logging.getLogger(__name__)


# ============================================================
# APPLICATION LIFESPAN
# ============================================================

@asynccontextmanager
async def lifespan(app: FastAPI):
    # --------------------------------------------------------
    # MongoDB
    # --------------------------------------------------------

    try:
        test_connection()
    except Exception as exc:
        logger.error("MongoDB unavailable: %s", exc)
    else:
        logger.info("MongoDB online")

    # --------------------------------------------------------
    # Forecast cache
    # --------------------------------------------------------

    initialize_forecast_cache()

    # --------------------------------------------------------
    # MQTT
    # --------------------------------------------------------

    try:
        mqtt_subscriber.connect()
    except Exception as exc:
        logger.error("MQTT startup failed: %s", exc)

    logger.info("AgroWeather API online")

    yield

    # --------------------------------------------------------
    # Shutdown
    # --------------------------------------------------------

    mqtt_subscriber.disconnect()


# ============================================================
# FASTAPI APPLICATION
# ============================================================

app = FastAPI(
    title=APP_NAME,
    version=APP_VERSION,
    description=(
        "AgroWeather weather API"
    ),
    lifespan=lifespan,
)

app.state.mqtt_subscriber = mqtt_subscriber


# ============================================================to be changed in prod
# CORS                  
# ============================================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Compress JSON responses; the event-stream chat is left alone.
app.add_middleware(GZipMiddleware, minimum_size=800)


# ============================================================
# ROUTERS
# ============================================================

app.include_router(weather_router)

app.include_router(forecast_router)

app.include_router(auth_router)

app.include_router(calendar_router)

app.include_router(contact_router)

app.include_router(chat_router)

app.include_router(plantings_router)

app.include_router(advisor_router)

app.include_router(admin_router)


# ============================================================
# ROOT
# ============================================================

@app.get("/")
def root():

    return {
        "name": APP_NAME,
        "version": APP_VERSION,
        "status": "online",
        "message": "AgroWeather API is running.",
    }


# ============================================================
# HEALTH
# ============================================================

@app.get("/health")
def health():

    mongo_status = "offline"

    try:

        test_connection()

        mongo_status = "online"

    except Exception:

        mongo_status = "offline"

    return {
        "api": "online",
        "mongodb": mongo_status,
        "mqtt": (
            "connected"
            if mqtt_subscriber.running
            else "offline"
        ),
        "timestamp": datetime.now(
            timezone.utc
        ).isoformat(),
    }