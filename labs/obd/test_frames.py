import asyncio
import json
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from probe import MAX_REPLY, append_chunk, ble, probe, response

class FrameTest(unittest.TestCase):
    def test_completed_prompt_excludes_the_next_exchange(self):
        self.assertIsNone(response("NO DATA\r>412F80\r>", 0x2F, 1))
        self.assertEqual(response("012F\r  SEARCHING...41 2F 00\r>412FFF", 0x2F, 1), 0)

    def test_interrupted_or_truncated_batch_cannot_establish_a_reading(self):
        for error in ("STOPPED", "BUFFER FULL", "CAN ERROR", "UNABLE TO CONNECT"):
            self.assertIsNone(response("41057B\r" + error, 5, 1), error)

    def test_damaged_second_controller_cannot_confirm_the_first_controllers_value(self):
        for value in range(256):
            good = f"41 2F {value:02X}"
            self.assertEqual(response(f"{good}\r{good}\r>", 0x2F, 1), value)
            for damaged in ("41 2F", "41 2F 8", "41 2F GG", "41 2F 80 FF"):
                for lines in ((good, damaged), (damaged, good)):
                    self.assertIsNone(response("\r".join(lines), 0x2F, 1), (value, lines))
        self.assertEqual(response("41 05 7\r41 2F 00\r>", 0x2F, 1), 0)

    def test_incomplete_capability_map_cannot_mark_other_signals_unsupported(self):
        fixture = json.loads(Path(__file__).with_name("example.json").read_text())
        fixture["0100"] = "41 00 08 00 00 00\r41 00 00 08\r>"
        sent = []
        async def command(request):
            sent.append(request)
            return fixture[request]
        readings = asyncio.run(probe(command))
        self.assertTrue(all(r == {"status": "unknown", "value": None} for r in readings.values()))
        self.assertEqual(sent[-1], "0100")

    def test_different_ecus_can_advertise_different_supported_parameters(self):
        fixture = json.loads(Path(__file__).with_name("example.json").read_text())
        fixture["0100"] = "410008000000\r410000080001\r>"
        requested = []
        async def command(request):
            requested.append(request)
            return fixture[request]
        values = asyncio.run(probe(command))
        self.assertEqual(values["coolant_c"]["value"], 83)
        self.assertEqual(values["speed_kmh"]["value"], 0)
        self.assertIn("0120", requested)
        self.assertEqual(values["fuel_percent"]["value"], 50.2)


    def test_all_byte_boundaries_and_bounded_prompt(self):
        frame = b"41 2F 80\r>"
        for boundary in range(len(frame)):
            buffer = bytearray()
            self.assertIsNone(append_chunk(buffer, frame[:boundary]))
            self.assertEqual(response(append_chunk(buffer, frame[boundary:]), 0x2F, 1), 128)
        self.assertEqual(append_chunk(bytearray(), b"A" * MAX_REPLY + b">"), "A" * MAX_REPLY)
        with self.assertRaises(ValueError):
            append_chunk(bytearray(b"A" * MAX_REPLY), b"X>")

    def test_fragmented_ble_session_and_passive_discovery(self):
        fixture = json.loads(Path(__file__).with_name("example.json").read_text())
        writer = SimpleNamespace(uuid="writer", properties=["write-without-response"])
        notifier = SimpleNamespace(uuid="notifier", properties=["indicate"])
        sent = []
        class Client:
            def __init__(self, *args, **kwargs):
                class Services(list):
                    def get_characteristic(self, uuid):
                        return {"writer": writer, "notifier": notifier}.get(uuid)
                self.services = Services([SimpleNamespace(uuid="elm", characteristics=[writer, notifier])])
            async def __aenter__(self):
                return self
            async def __aexit__(self, *args):
                pass
            async def start_notify(self, char, callback):
                self.receive = callback
            async def write_gatt_char(self, char, data, response):
                request = data.decode().strip()
                sent.append(request)
                for byte in (fixture[request].partition(">")[0] + ">").encode():
                    self.receive(notifier, bytes([byte]))

        args = SimpleNamespace(scan=False, ble="test", services=True, write="writer", notify="notifier")
        with patch.dict("sys.modules", {"bleak": SimpleNamespace(BleakClient=Client, BleakScanner=object)}):
            self.assertEqual(asyncio.run(ble(args))[0]["service"], "elm")
            self.assertEqual(sent, [])
            args.services = False
            args.notify = "writer"
            with self.assertRaisesRegex(ValueError, "cannot return"):
                asyncio.run(ble(args))
            self.assertEqual(sent, [])
            args.notify = "notifier"
            self.assertEqual(asyncio.run(ble(args))["fuel_percent"]["value"], 50.2)
            self.assertEqual(sent[0], "ATI")
