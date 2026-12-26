import asyncio
import json
from pathlib import Path
import unittest
from probe import probe, response


class ReaderTest(unittest.TestCase):
    def run_probe(self, changes=None):
        fixture = json.loads(Path(__file__).with_name("example.json").read_text())
        fixture.update(changes or {})
        self.requests = []
        async def command(request):
            self.requests.append(request)
            return fixture[request]
        return asyncio.run(probe(command))

    def test_read_only_discovery(self):
        self.assertEqual(self.run_probe(), {
            "coolant_c": {"status": "ok", "value": 83}, "speed_kmh": {"status": "ok", "value": 0},
            "fuel_percent": {"status": "ok", "value": 50.2}, "control_module_volts": {"status": "ok", "value": 12.59},
            "odometer_km": {"status": "unsupported", "value": None}})
        self.assertNotIn("01A6", self.requests)
        self.assertTrue(all(r.startswith(("AT","01")) for r in self.requests))

    def test_no_data_is_not_zero_and_conflicting_controllers_are_unknown(self):
        data = self.run_probe({"0105": "NO DATA", "012F": "412F00\r412FFF"})
        self.assertEqual(data["coolant_c"]["status"], "unavailable")
        self.assertIsNone(data["fuel_percent"]["value"])
        self.assertEqual(response("012F\r41 2F 00\r412F00\r>", 47, 1), 0)

    def test_timeout_and_unavailable_page_do_not_invent_support(self):
        data = self.run_probe({"0120":"NO DATA"})
        self.assertEqual(data["fuel_percent"]["status"], "unknown")
        self.assertIsNone(data["odometer_km"]["value"])

    def test_supported_odometer(self):
        data = self.run_probe({"0140":"414000000001", "0160":"416000000001", "0180":"418000000001",
                               "01A0":"41A004000000", "01A6":"41A600164F20"})
        self.assertEqual(data["odometer_km"]["value"], 146204.8)

    def test_unknown_adapter_is_left_alone(self):
        with self.assertRaises(ValueError):
            self.run_probe({"ATI":"?"})
        self.assertEqual(self.requests, ["ATI"])

    def test_rejects_bad_or_unrelated_frames(self):
        for data in ["7F0112", "41050000", "41 05 GG", "NO DATA", "0105"]:
            self.assertIsNone(response(data, 5, 1))

