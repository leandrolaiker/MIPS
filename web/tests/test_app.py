import json
import unittest
from datetime import datetime

import app


class ReadingTests(unittest.TestCase):
    def test_simulated_readings_have_expected_fields_and_ranges(self):
        reading = app.generate_reading()

        self.assertEqual(
            set(reading),
            {"BPM", "Temperatura", "Indice UV", "SpO2", "timestamp", "simulated"},
        )
        self.assertTrue(reading["simulated"])
        self.assertTrue(55 <= reading["BPM"] <= 105)
        self.assertTrue(35.8 <= reading["Temperatura"] <= 37.7)
        self.assertTrue(0 <= reading["Indice UV"] <= 8)
        self.assertTrue(93 <= reading["SpO2"] <= 100)
        datetime.fromisoformat(reading["timestamp"].replace("Z", "+00:00"))

    def test_normalize_reading_rejects_out_of_range_values(self):
        reading = app.generate_reading()
        reading["SpO2"] = 101

        with self.assertRaisesRegex(ValueError, "SpO2 must be between"):
            app.normalize_reading(json.dumps(reading).encode("utf-8"))

    def test_normalize_reading_rejects_invalid_json(self):
        with self.assertRaisesRegex(ValueError, "valid UTF-8 JSON"):
            app.normalize_reading(b"{invalid")


class DashboardRouteTests(unittest.TestCase):
    def test_vitals_endpoint_reports_disconnected_empty_state(self):
        with app.state_lock:
            app.broker_states["subscriber"] = "disconnected"
            app.broker_states["publisher"] = "disconnected"
            app.latest_reading = None
            app.latest_reading_received_at = None

        response = app.app.test_client().get("/api/vitals")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["broker_state"], "disconnected")
        self.assertFalse(response.get_json()["broker_connected"])
        self.assertIsNone(response.get_json()["data"])

    def test_vitals_endpoint_keeps_last_reading_and_receipt_time_offline(self):
        reading = {
            "BPM": 72,
            "Temperatura": 36.7,
            "Indice UV": 2,
            "SpO2": 98,
            "timestamp": "2026-12-02T16:30:00Z",
            "simulated": False,
        }
        received_at = "2026-12-02T16:30:01Z"
        with app.state_lock:
            app.broker_states["subscriber"] = "disconnected"
            app.latest_reading = reading
            app.latest_reading_received_at = received_at

        response = app.app.test_client().get("/api/vitals")
        payload = response.get_json()
        self.assertFalse(payload["broker_connected"])
        self.assertEqual(payload["data"], reading)
        self.assertEqual(payload["reading_received_at"], received_at)


if __name__ == "__main__":
    unittest.main()
