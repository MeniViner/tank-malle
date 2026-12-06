"""Standalone diagnostic reader. Choose an explicit serial port or BLE peripheral."""
import argparse
import asyncio
import json
import re
from time import monotonic

# SAE J1979 service 01. Names deliberately distinguish ECU voltage from battery testing.
SIGNALS = {
    0x05: ("coolant_c", 1, lambda n: n - 40),
    0x0D: ("speed_kmh", 1, lambda n: n),
    0x2F: ("fuel_percent", 1, lambda n: round(n * 100 / 255, 2)),
    0x42: ("control_module_volts", 2, lambda n: n / 1000),
    0xA6: ("odometer_km", 4, lambda n: n / 10),
}


def response(reply, pid, size):
    """Headers and spaces are disabled during setup. Ambiguous ECU responses are unavailable."""
    prefix = bytes([0x41, pid])
    values = set()
    for line in reply.upper().replace(">", "").splitlines():
        line = line.removeprefix("SEARCHING...").strip().replace(" ", "")
        if not re.fullmatch("[0-9A-F]+", line) or len(line) % 2:
            continue
        frame = bytes.fromhex(line)
        if len(frame) == size + 2 and frame.startswith(prefix):
            values.add(int.from_bytes(frame[2:], "big"))
    return values.pop() if len(values) == 1 else None


async def probe(command):
    identity = await command("ATI")
    if not re.search(r"ELM327|STN\d+", identity, flags=re.I):
        raise ValueError("Adapter did not identify as ELM327/STN. Use the vendor app for this transport.")
    for setup in ("ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"):
        reply = await command(setup)
        if "OK" not in reply.upper().replace(">", "").split():
            raise ValueError("Adapter could not configure its read interface: " + setup)
    signals = {label: {"status": "unknown", "value": None} for label, _, _ in SIGNALS.values()}
    for base in range(0, 0xA1, 0x20):
        bitmap = response(await command(f"01{base:02X}"), base, 4)
        if bitmap is None:
            break
        for pid, (name, size, convert) in SIGNALS.items():
            if not base < pid <= base + 32:
                continue
            if not bitmap & (1 << (32 - (pid - base))):
                signals[name]["status"] = "unsupported"
                continue
            raw = response(await command(f"01{pid:02X}"), pid, size)
            signals[name] = {"status": "ok" if raw is not None else "unavailable",
                             "value": convert(raw) if raw is not None else None}
        if not bitmap & 1:
            for pid, (name, _, _) in SIGNALS.items():
                if pid > base + 32:
                    signals[name]["status"] = "unsupported"
            break
    return signals


def serial_probe(port, baud):
    import serial  # optional; replay and BLE discovery do not need pyserial
    with serial.Serial(port, baudrate=baud, timeout=.25, write_timeout=2) as stream:
        stream.reset_input_buffer()

        async def command(request):
            stream.write((request + "\r").encode("ascii"))
            data = bytearray()
            until = monotonic() + 12
            while monotonic() < until and len(data) < 4096:
                data.extend(stream.read(max(1, min(stream.in_waiting, 256))))
                if b">" in data:
                    return data.partition(b">")[0].decode("ascii", errors="replace")
            raise TimeoutError("No complete adapter response to " + request)
        return asyncio.run(probe(command))


async def ble(args):
    from bleak import BleakClient, BleakScanner
    if args.scan:
        return [{"name": d.name, "address": d.address} for d in await BleakScanner.discover(timeout=6)]
    async with BleakClient(args.ble, timeout=12) as client:
        if args.services:
            return [{"service": s.uuid, "characteristics": [{"uuid": c.uuid, "properties": c.properties}
                    for c in s.characteristics]} for s in client.services]
        if not args.write or not args.notify:
            raise ValueError("Specify the documented ELM write and notify characteristics, or use --services.")
        writer = client.services.get_characteristic(args.write)
        if writer is None or not {"write", "write-without-response"}.intersection(writer.properties):
            raise ValueError("Selected characteristic is not a command writer")
        queue = asyncio.Queue()
        await client.start_notify(args.notify, lambda _, data: queue.put_nowait(bytes(data)))

        async def command(request):
            await client.write_gatt_char(writer, (request + "\r").encode("ascii"), response="write" in writer.properties)
            data = bytearray()
            until = asyncio.get_running_loop().time() + 12
            while len(data) < 4096:
                data.extend(await asyncio.wait_for(queue.get(), until - asyncio.get_running_loop().time()))
                if b">" in data:
                    return data.partition(b">")[0].decode("ascii", errors="replace")
            raise ValueError("Adapter reply exceeded one bounded frame")
        return await probe(command)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    choice = parser.add_mutually_exclusive_group(required=True)
    choice.add_argument("--serial", metavar="PORT")
    choice.add_argument("--scan", action="store_true", help="List nearby BLE peripherals")
    choice.add_argument("--ble", metavar="ADDRESS", help="Address or macOS peripheral UUID")
    choice.add_argument("--replay", metavar="FILE", help="Replay a JSON map of commands to adapter replies")
    parser.add_argument("--services", action="store_true", help="Discover exposed BLE services without issuing diagnostic commands")
    parser.add_argument("--notify", metavar="UUID")
    parser.add_argument("--write", metavar="UUID")
    parser.add_argument("--baud", type=int, default=38400)
    args = parser.parse_args()
    if args.replay:
        with open(args.replay, encoding="utf-8") as source:
            fixture = json.load(source)
        async def command(request):
            return fixture[request]
        result = asyncio.run(probe(command))
    elif args.serial:
        result = serial_probe(args.serial, args.baud)
    else:
        result = asyncio.run(ble(args))
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
