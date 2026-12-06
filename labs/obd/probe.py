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


ERROR_LINES = {"STOPPED", "BUFFER FULL", "CAN ERROR", "BUS ERROR", "UNABLE TO CONNECT", "BUS INIT: ERROR", "DATA ERROR", "NO DATA", "?"}
MAX_REPLY = 4096


def frame_values(reply, pid, size):
    """Parse only the first exchange. A stopped batch may omit a disagreeing ECU."""
    exchange = reply.partition(">")[0]
    if len(exchange) > MAX_REPLY:
        return set()
    lines = [line.strip().upper().removeprefix("SEARCHING...").strip() for line in exchange.splitlines()]
    if any(line in ERROR_LINES for line in lines):
        return set()
    prefix = f"41{pid:02X}"
    values = set()
    for line in lines:
        line = "".join(line.split())
        if not line.startswith(prefix):
            continue
        # A second controller's damaged answer can hide a conflicting value
        # or an additional support bit, even if its neighbour decoded cleanly.
        payload = line[len(prefix):]
        if len(payload) != size * 2 or not re.fullmatch("[0-9A-F]+", payload):
            return set()
        values.add(int(payload, 16))
    return values


def response(reply, pid, size):
    values = frame_values(reply, pid, size)
    return values.pop() if len(values) == 1 else None


def append_chunk(buffer, chunk):
    """Wait for a prompt without accepting an oversized or partial transport frame."""
    body, prompt, _ = chunk.partition(b">")
    if len(buffer) + len(body) > MAX_REPLY:
        raise ValueError("Adapter reply exceeded one bounded frame")
    buffer.extend(body)
    return buffer.decode("ascii", errors="replace") if prompt else None


async def probe(command):
    identity = (await command("ATI")).partition(">")[0]
    if not re.search(r"ELM327|STN\d+", identity, flags=re.I):
        raise ValueError("Adapter did not identify as ELM327/STN. Use the vendor app for this transport.")
    for setup in ("ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"):
        reply = (await command(setup)).partition(">")[0]
        lines = [line.strip().upper() for line in reply.splitlines()]
        if "OK" not in lines or any(line in ERROR_LINES for line in lines):
            raise ValueError("Adapter could not configure its read interface: " + setup)
    signals = {label: {"status": "unknown", "value": None} for label, _, _ in SIGNALS.values()}
    for base in range(0, 0xA1, 0x20):
        maps = frame_values(await command(f"01{base:02X}"), base, 4)
        if not maps:
            break
        # Any responding controller can implement a PID. A measurement still
        # needs matching values from all controllers that answered that request.
        bitmap = 0
        for supported in maps:
            bitmap |= supported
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
            while monotonic() < until:
                reply = append_chunk(data, stream.read(max(1, min(stream.in_waiting, 256))))
                if reply is not None:
                    return reply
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
        notifier = client.services.get_characteristic(args.notify)
        if notifier is None or not {"notify", "indicate"}.intersection(notifier.properties):
            raise ValueError("Selected characteristic cannot return diagnostic replies")
        queue = asyncio.Queue(maxsize=128)
        overflow = False

        def receive(_, chunk):
            nonlocal overflow
            if queue.full():
                overflow = True
            else:
                queue.put_nowait(bytes(chunk))

        await client.start_notify(notifier, receive)

        async def command(request):
            if overflow or not queue.empty():
                raise ValueError("Unsolicited adapter data; start a fresh session")
            await client.write_gatt_char(writer, (request + "\r").encode("ascii"), response="write" in writer.properties)
            data = bytearray()
            until = asyncio.get_running_loop().time() + 12
            while not overflow:
                chunk = await asyncio.wait_for(queue.get(), until - asyncio.get_running_loop().time())
                reply = append_chunk(data, chunk)
                if reply is not None:
                    return reply
            raise ValueError("Adapter sent more data than the reader could process")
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
    if (args.services or args.write or args.notify) and not args.ble:
        parser.error("--services, --write and --notify require --ble")
    if args.ble and (args.services and (args.write or args.notify) or not args.services and not (args.write and args.notify)):
        parser.error("Use --ble with --services alone or with both --write and --notify")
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
