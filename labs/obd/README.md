# Isolated OBD reader

Standalone PC/Mac lab. Nothing in the Android application, web app, workspace dependencies, OTA or build imports it.

Reproduce the synthetic session without a vehicle or third-party packages (Python 3.9+):

```sh
cd labs/obd
python3 -m unittest -v
python3 probe.py --replay example.json
```

For a KONNWEI MAXOBD, the manufacturer documents Bluetooth and its own mobile app. The public product sheet does not establish that the device exposes an ELM-compatible interface or publish characteristic UUIDs. First use passive discovery on a compatible computer while parked. Close other apps using the adapter. On macOS use the peripheral UUID printed by the scan.

```sh
python3 -m venv .venv
.venv/bin/pip install bleak
.venv/bin/python probe.py --scan
.venv/bin/python probe.py --ble PERIPHERAL --services
```

Only for a documented ELM transport, supply its write/notification UUIDs with `--ble PERIPHERAL --write UUID --notify UUID`, or install `pyserial` in the same environment and use `--serial PORT` for a paired serial device. Stop at service discovery if the adapter exposes only a proprietary profile.

The reader requests advertised standard Mode 01 PIDs. It combines support bitmaps from multiple responding ECUs. Readings must agree across responders. A stopped or oversized reply is discarded, and a prompt ends the current exchange. Zero, unsupported, ambiguous and missing readings are distinct. Coolant is °C, fuel is percent, speed is km/h, voltage is at the ECU and the optional odometer is km. Distance since codes were cleared is a different reading. Commands that clear faults, run actuator tests or change vehicle configuration are outside this reader.

[KONNWEI MAXOBD](https://www.konnwei.com/product/470.html) · [Standard OBD parameter list](https://www.obdautodoctor.com/help/articles/supported-obd-parameters/)
