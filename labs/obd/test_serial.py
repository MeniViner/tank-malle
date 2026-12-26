"""Exercise the serial transport without optional packages or a connected car."""
import json
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from probe import serial_probe


class SerialTest(unittest.TestCase):
    def test_fragmented_session_and_unfinished_batch_on_real_reader(self):
        fixture = json.loads(Path(__file__).with_name("example.json").read_text())

        class Port:
            def __init__(self, *args, **kwargs):
                self.buffer = bytearray(b"stale prompt>")
                self.sent = []

            def __enter__(self):
                return self

            def __exit__(self, *args):
                pass

            def reset_input_buffer(self):
                self.buffer.clear()

            @property
            def in_waiting(self):
                return len(self.buffer)

            def write(self, data):
                self.assert_drained()
                request = data.decode("ascii").removesuffix("\r")
                self.sent.append(request)
                self.buffer.extend((fixture[request].partition(">")[0] + ">").encode("ascii"))

            def assert_drained(self):
                if self.buffer:
                    raise AssertionError("The next command arrived before the previous prompt")

            def read(self, n):
                size = min(n, 2)
                part = bytes(self.buffer[:size])
                del self.buffer[:size]
                return part

        port = Port()
        with patch.dict("sys.modules", {"serial": SimpleNamespace(Serial=lambda *args, **kwargs: port)}):
            self.assertEqual(serial_probe("simulated", 38400)["coolant_c"]["value"], 83)
            self.assertEqual(port.sent[0], "ATI")
            self.assertNotIn("01A6", port.sent)
            fixture["0105"] = "41057B\rSTOPPED\r"
            self.assertEqual(serial_probe("simulated", 38400)["coolant_c"], {"status":"unavailable","value":None})

    def test_later_exchange_cannot_identify_or_configure_adapter_in_replay(self):
        import asyncio
        from probe import probe
        for responses in ({"ATI":"?\r>ELM327"}, {"ATI":"ELM327","ATE0":"?\r> OK"}):
            async def command(request):
                if request not in responses:
                    self.fail("continued after rejected identification or setup")
                return responses[request]
            with self.assertRaises(ValueError):
                asyncio.run(probe(command))
