import json
import logging
import ssl
import time
from datetime import datetime, timezone
from threading import Lock, Thread

import certifi
import paho.mqtt.client as mqtt

from server.config import (
    MQTT_BROKER_HOST,
    MQTT_BROKER_PORT,
    MQTT_CLIENT_ID,
    MQTT_PASSWORD,
    MQTT_TOPIC,
    MQTT_USERNAME,
)

from server.services.weather_service import (
    save_weather_reading,
)
from server.database.mongodb import stations_collection
from server.services.log_notifications import log_once

logger = logging.getLogger(__name__)
STATION_OFFLINE_SECONDS = 600


class MQTTSubscriber:

    def __init__(self):
        self.client = None
        self.running = False
        self._broker_was_connected = False
        self._station_lock = Lock()
        self._station_last_seen = {}
        self._station_states = {}
        self._monitor_started = False

    # ========================================================
    # CONNECT
    # ========================================================

    def connect(self):
        if not MQTT_BROKER_HOST:
            logger.warning("MQTT is disabled: MQTT_BROKER_HOST is empty.")
            return False

        if not MQTT_USERNAME:
            raise RuntimeError("MQTT_USERNAME is not configured.")

        if not MQTT_PASSWORD:
            raise RuntimeError("MQTT_PASSWORD is not configured.")

        self.client = mqtt.Client(
            mqtt.CallbackAPIVersion.VERSION2,
            client_id=MQTT_CLIENT_ID,
        )

        self.client.username_pw_set(
            MQTT_USERNAME,
            MQTT_PASSWORD,
        )

        self.client.tls_set(
            ca_certs=certifi.where(),
            tls_version=ssl.PROTOCOL_TLS_CLIENT,
        )

        self.client.reconnect_delay_set(
            min_delay=1,
            max_delay=60,
        )

        self.client.on_connect = self.on_connect
        self.client.on_disconnect = self.on_disconnect
        self.client.on_message = self.on_message

        self.client.connect(
            MQTT_BROKER_HOST,
            MQTT_BROKER_PORT,
            keepalive=60,
        )

        self.client.loop_start()
        return True

    # ========================================================
    # CONNECT CALLBACK
    # ========================================================

    def on_connect(
        self,
        client,
        userdata,
        flags,
        reason_code,
        properties,
    ):
        if reason_code == 0:
            self.running = True
            if not self._broker_was_connected:
                log_once(
                    logger,
                    "mqtt-broker-connected",
                    logging.INFO,
                    "MQTT broker connected",
                )
                self._broker_was_connected = True

            result, mid = client.subscribe(MQTT_TOPIC, qos=1)

            if result != mqtt.MQTT_ERR_SUCCESS:
                logger.error("MQTT subscription failed: %s", result)
        else:
            self.running = False
            logger.error("MQTT broker connection failed: %s", reason_code)

    # ========================================================
    # DISCONNECT CALLBACK
    # ========================================================

    def on_disconnect(
        self,
        client,
        userdata,
        disconnect_flags,
        reason_code,
        properties,
    ):
        self.running = False
        if self._broker_was_connected:
            log_once(
                logger,
                "mqtt-broker-disconnected",
                logging.WARNING,
                "MQTT broker disconnected; reconnecting",
            )
            self._broker_was_connected = False

    # ========================================================
    # MESSAGE CALLBACK
    # ========================================================

    def on_message(
        self,
        client,
        userdata,
        message,
    ):
        try:
            payload = json.loads(message.payload.decode("utf-8"))

            if not isinstance(payload, dict):
                logger.warning("MQTT payload rejected: expected a JSON object")
                return

            weather = save_weather_reading(payload)
            self._station_seen(str(weather.get("station_id", "station_01")))

        except json.JSONDecodeError:
            logger.warning("MQTT payload rejected: invalid JSON")

        except Exception as exc:
            logger.error("MQTT weather processing failed: %s", exc)

    # ========================================================
    # DISCONNECT
    # ========================================================

    def disconnect(self):
        self.running = False

        if self.client is not None:
            self.client.loop_stop()
            self.client.disconnect()

    def _station_seen(self, station_id: str) -> None:
        now = time.monotonic()
        with self._station_lock:
            previous = self._station_states.get(station_id)
            self._station_last_seen[station_id] = now
            if previous != "online":
                self._station_states[station_id] = "online"
                logger.info("Weather station online: %s", station_id)

        if not self._monitor_started:
            self._monitor_started = True
            Thread(
                target=self._monitor_stations,
                name="station-health",
                daemon=True,
            ).start()

    def _monitor_stations(self) -> None:
        while True:
            time.sleep(30)
            now = time.monotonic()
            with self._station_lock:
                offline_ids = []
                for station_id, last_seen in list(self._station_last_seen.items()):
                    if (
                        self._station_states.get(station_id) == "online"
                        and now - last_seen >= STATION_OFFLINE_SECONDS
                    ):
                        self._station_states[station_id] = "offline"
                        offline_ids.append(station_id)

            for station_id in offline_ids:
                try:
                    stations_collection.update_one(
                        {"station_id": station_id},
                        {
                            "$set": {
                                "status": "offline",
                                "updated_at": datetime.now(timezone.utc),
                            }
                        },
                    )
                except Exception as exc:
                    logger.error(
                        "Could not update station status for %s: %s",
                        station_id,
                        exc,
                    )
                else:
                    logger.warning("Weather station offline: %s", station_id)