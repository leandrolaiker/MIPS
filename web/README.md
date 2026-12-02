# MIPS | Muñequera inteligente preventiva señalizadora

This Flask app renders the MIPS dashboard, subscribes to an MQTT topic, and serves the latest wristband reading to the browser. A simulator publishes clearly marked test readings to that same topic by default.

The generated readings are for UI/demo testing only. They are not measurements from a person and must not be used for clinical decisions.

## Run locally

1. Start an MQTT broker, for example Mosquitto:

   ```sh
   mosquitto -v
   ```

2. Install the Python dependencies and start the app:

   ```sh
   python3 -m pip install -r requirements.txt
   python3 app.py
   ```

3. Open <http://127.0.0.1:5000>.

The simulator publishes every two seconds to `monitor/vitals`. The dashboard receives readings through Flask at `/api/vitals`; browser code does not connect directly to the broker.
Flask's built-in server is for local development and demos, not production deployment.

## Configuration

Configure these environment variables before starting `app.py`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `MQTT_HOST` | `127.0.0.1` | Broker hostname or IP |
| `MQTT_PORT` | `1883` | Broker port |
| `MQTT_TOPIC` | `monitor/vitals` | Topic to publish and subscribe to |
| `MQTT_CLIENT_ID` | `mips-armwrap` | Base client ID (subscriber and publisher get separate suffixes) |
| `MQTT_USERNAME` | unset | Optional broker username |
| `MQTT_PASSWORD` | unset | Optional broker password |
| `MQTT_PUBLISH_INTERVAL` | `2` | Simulator interval in seconds |
| `SIMULATOR_ENABLED` | `true` | Disable generated values with `false` |
| `FLASK_HOST` | `127.0.0.1` | Flask bind address |
| `FLASK_PORT` | `5000` | Flask HTTP port |

Example for a broker on another machine:

```sh
MQTT_HOST=192.168.1.20 MQTT_TOPIC=clinic/vitals python3 app.py
```

When `SIMULATOR_ENABLED=false`, the Flask subscriber still updates the dashboard from messages published by another MQTT device. Messages must be JSON objects with numeric `BPM`, `Temperatura`, `Indice UV`, and `SpO2` fields. `timestamp` and `simulated` are optional.

For a manual test with Mosquitto clients, disable the simulator and publish one sample:

```sh
SIMULATOR_ENABLED=false python3 app.py
```

In another terminal:

```sh
mosquitto_pub -h 127.0.0.1 -t monitor/vitals \
  -m '{"BPM":72,"Temperatura":36.7,"Indice UV":3,"SpO2":98}'
```

## Tests

```sh
python3 -m unittest discover -s tests
```
