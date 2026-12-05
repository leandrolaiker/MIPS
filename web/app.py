import json
import logging
import math
import os
import random
import threading
from datetime import datetime, timezone
from pathlib import Path

import paho.mqtt.client as mqtt
from flask import Flask, jsonify, render_template


BASE_DIR = Path(__file__).resolve().parent
MQTT_HOST = os.getenv("MQTT_HOST", "127.0.0.1").strip()
MQTT_PORT = int(os.getenv("MQTT_PORT", "1883"))
MQTT_TOPIC = os.getenv("MQTT_TOPIC", "monitor/vitals").strip()
MQTT_CLIENT_ID = os.getenv("MQTT_CLIENT_ID", "mips-armwrap").strip()
MQTT_USERNAME = os.getenv("MQTT_USERNAME")
MQTT_PASSWORD = os.getenv("MQTT_PASSWORD")
PUBLISH_INTERVAL = float(os.getenv("MQTT_PUBLISH_INTERVAL", "2"))
FLASK_HOST = os.getenv("FLASK_HOST", "0.0.0.0")
FLASK_PORT = int(os.getenv("PORT", "5000"))


def read_bool_setting(name, default):
    value = os.getenv(name)
    if value is None:
        return default
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise ValueError(f"{name} must be true or false.")


SIMULATOR_ENABLED = read_bool_setting("SIMULATOR_ENABLED", True)

if not MQTT_HOST:
    raise ValueError("MQTT_HOST must not be empty.")
if not 1 <= MQTT_PORT <= 65535:
    raise ValueError("MQTT_PORT must be between 1 and 65535.")
if not MQTT_TOPIC or "+" in MQTT_TOPIC or "#" in MQTT_TOPIC:
    raise ValueError("MQTT_TOPIC must be a non-empty publish topic without wildcards.")
if not MQTT_CLIENT_ID:
    raise ValueError("MQTT_CLIENT_ID must not be empty.")
if not math.isfinite(PUBLISH_INTERVAL) or PUBLISH_INTERVAL <= 0:
    raise ValueError("MQTT_PUBLISH_INTERVAL must be a positive number.")
if not 1 <= FLASK_PORT <= 65535:
    raise ValueError("FLASK_PORT must be between 1 and 65535.")
if MQTT_PASSWORD and not MQTT_USERNAME:
    raise ValueError("Set MQTT_USERNAME when MQTT_PASSWORD is configured.")


logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("mips")

app = Flask(
    __name__,
    template_folder=str(BASE_DIR),
    static_folder=str(BASE_DIR / "static"),
)

state_lock = threading.Lock()
service_lock = threading.Lock()
stop_event = threading.Event()
publisher_connected = threading.Event()
broker_states = {"subscriber": "disconnected", "publisher": "disconnected"}
latest_reading = None
latest_reading_received_at = None
services_started = False
mqtt_clients = []
publisher_thread = None


def utc_timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def clamp(value, lower, upper):
    return max(lower, min(upper, value))


def generate_reading(previous_uv=None):
    """Create one plausible, explicitly simulated sensor sample."""
    if previous_uv is None:
        uv = random.randint(0, 8)
    elif random.random() < 0.9:
        uv = previous_uv
    else:
        uv = clamp(previous_uv + random.choice((-1, 1)), 0, 8)

    return {
        "BPM": int(round(clamp(random.gauss(74, 7), 55, 105))),
        "Temperatura": round(clamp(random.gauss(36.7, 0.25), 35.8, 37.7), 1),
        "Indice UV": uv,
        "SpO2": int(round(clamp(random.gauss(97.5, 1.0), 93, 100))),
        "timestamp": utc_timestamp(),
        "simulated": True,
    }


def normalize_reading(payload):
    try:
        reading = json.loads(payload.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ValueError("Payload must be valid UTF-8 JSON.") from error

    if not isinstance(reading, dict):
        raise ValueError("Payload must be a JSON object.")

    limits = {
        "BPM": (30, 220, 0),
        "Temperatura": (25, 45, 1),
        "Indice UV": (0, 20, 1),
        "SpO2": (50, 100, 1),
    }
    normalized = {}
    for field, (minimum, maximum, digits) in limits.items():
        value = reading.get(field)
        if isinstance(value, bool):
            raise ValueError(f"{field} must be numeric.")
        try:
            number = float(value)
        except (TypeError, ValueError) as error:
            raise ValueError(f"{field} must be numeric.") from error
        if not math.isfinite(number) or not minimum <= number <= maximum:
            raise ValueError(f"{field} must be between {minimum} and {maximum}.")
        normalized[field] = int(round(number)) if digits == 0 else round(number, digits)

    timestamp = reading.get("timestamp")
    normalized["timestamp"] = timestamp if isinstance(timestamp, str) and timestamp else utc_timestamp()
    normalized["simulated"] = reading.get("simulated") is True
    return normalized


def set_broker_state(role, value):
    with state_lock:
        broker_states[role] = value
    if role == "publisher":
        if value == "connected":
            publisher_connected.set()
        else:
            publisher_connected.clear()


@app.get("/")
def dashboard():
    return render_template("MIPS.html")


@app.get("/api/vitals")
def get_vitals():
    with state_lock:
        return jsonify({
            "broker_state": broker_states["subscriber"],
            "broker_connected": broker_states["subscriber"] == "connected",
            "publisher_connected": broker_states["publisher"] == "connected",
            "simulator_enabled": SIMULATOR_ENABLED,
            "data": latest_reading.copy() if latest_reading else None,
            "reading_received_at": latest_reading_received_at,
        })


@app.get("/health")
def health():
    with state_lock:
        return jsonify({
            "status": "ok",
            "broker_state": broker_states["subscriber"],
            "publisher_connected": broker_states["publisher"] == "connected",
        })


def create_mqtt_client(role):
    client = mqtt.Client(
        callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"{MQTT_CLIENT_ID}-{role}",
        protocol=mqtt.MQTTv311,
    )
    if MQTT_USERNAME:
        client.username_pw_set(MQTT_USERNAME, MQTT_PASSWORD)

    def on_connect(client, userdata, flags, reason_code, properties):
        if reason_code.is_failure:
            set_broker_state(role, "disconnected")
            logger.error("MQTT %s connection rejected: %s", role, reason_code)
            return

        set_broker_state(role, "connected")
        logger.info("MQTT %s connected to %s:%s", role, MQTT_HOST, MQTT_PORT)
        if role == "subscriber":
            result, _ = client.subscribe(MQTT_TOPIC, qos=1)
            if result != mqtt.MQTT_ERR_SUCCESS:
                logger.error("Could not subscribe to MQTT topic %s (code %s)", MQTT_TOPIC, result)
            else:
                logger.info("Subscribed to MQTT topic %s", MQTT_TOPIC)

    def on_disconnect(client, userdata, disconnect_flags, reason_code, properties):
        set_broker_state(role, "disconnected")
        if not stop_event.is_set():
            logger.warning("MQTT %s disconnected: %s", role, reason_code)

    def on_connect_fail(client, userdata):
        set_broker_state(role, "disconnected")
        logger.warning("Could not connect MQTT %s client to %s:%s; retrying", role, MQTT_HOST, MQTT_PORT)

    client.on_connect = on_connect
    client.on_disconnect = on_disconnect
    client.on_connect_fail = on_connect_fail

    if role == "subscriber":
        def on_message(client, userdata, message):
            global latest_reading, latest_reading_received_at
            try:
                reading = normalize_reading(message.payload)
            except ValueError as error:
                logger.warning("Ignoring invalid MQTT message on %s: %s", message.topic, error)
                return

            with state_lock:
                latest_reading = reading
                latest_reading_received_at = utc_timestamp()

        client.on_message = on_message

    return client


def publish_simulated_readings(client):
    previous_uv = None
    while not stop_event.is_set():
        if not publisher_connected.wait(timeout=0.5):
            continue

        reading = generate_reading(previous_uv)
        previous_uv = reading["Indice UV"]
        result = client.publish(
            MQTT_TOPIC,
            json.dumps(reading, allow_nan=False),
            qos=1,
            retain=True,
        )
        if result.rc != mqtt.MQTT_ERR_SUCCESS:
            logger.warning("Could not publish simulated reading (code %s)", result.rc)
        stop_event.wait(PUBLISH_INTERVAL)


def start_services():
    global services_started, publisher_thread, mqtt_clients
    with service_lock:
        if services_started:
            return
        services_started = True

    with state_lock:
        broker_states["subscriber"] = "connecting"
        if SIMULATOR_ENABLED:
            broker_states["publisher"] = "connecting"

    subscriber = create_mqtt_client("subscriber")
    clients = [subscriber]
    if SIMULATOR_ENABLED:
        clients.append(create_mqtt_client("publisher"))

    for client in clients:
        client.connect_async(MQTT_HOST, MQTT_PORT, keepalive=60)
        client.loop_start()
    mqtt_clients = clients

    if SIMULATOR_ENABLED:
        publisher_thread = threading.Thread(
            target=publish_simulated_readings,
            args=(clients[1],),
            name="mqtt-simulator",
            daemon=True,
        )
        publisher_thread.start()

    logger.info(
        "MIPS dashboard starting; MQTT broker %s:%s, topic %s, simulator %s",
        MQTT_HOST,
        MQTT_PORT,
        MQTT_TOPIC,
        "enabled" if SIMULATOR_ENABLED else "disabled",
    )


def stop_services():
    stop_event.set()
    for client in mqtt_clients:
        client.disconnect()
    for client in mqtt_clients:
        client.loop_stop()
    if publisher_thread and publisher_thread.is_alive():
        publisher_thread.join(timeout=2)


# Start MQTT services when running directly (e.g., python app.py)
# When used with Gunicorn, services should be started separately or via startup hook
start_services()

if __name__ == "__main__":
    try:
        app.run(
            host=FLASK_HOST,
            port=FLASK_PORT,
            debug=False,
            threaded=True,
            use_reloader=False,
        )
    finally:
        stop_services()
