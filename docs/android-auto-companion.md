# Android Auto station companion

The projected entry point is a point-of-interest Car App Library service. The phone publishes a snapshot for its signed-in active vehicle. The car displays nearby stations and navigation, that vehicle's last paid price, and the existing oil/maintenance, inspection and insurance reminder digest. It checks notification preferences, dates, snoozes and dismissals through the same code as the phone. Phone push and local scheduled reminders remain available from Account.

The **בית הרכב** grid opens **מפת תחנות**, **תחנות באזור**, **הרכב שלי** and **רישום בעצירה**. Station search matches names, networks and addresses in the offline catalog, including when there is no GPS fix. The vehicle section groups the fuel range, reminders and parked fuel journal. The map shows up to twelve station pins, within the host limit. Distances refer to the search location. Selecting a station opens its details and **ניווט לתחנה** hands off to navigation. Without a usable fix, **בדיקה מחדש** retries and **לרשימת התחנות** opens the saved stations. Android Auto chooses the application window and renders the POI map. Stop recording uses the driver's current position independently of that selection.

An optional fuel estimate shows litres and distance **to the configured reserve**. While today's snapshot is recent, the car can apply new measured distance from the native recorder without reopening the phone. Older snapshots are labelled or suppressed. This is a consumption model, not an ECU reading. There is no station-specific “fuel quality” score: the route, traffic and fill endpoints confound it.

The range row identifies a habit-based estimate, an estimate informed by recorded distance, or an interrupted GPS trace since the most recent usable odometer. The [vehicle home and map design studies](../design/android-auto/index.html) demonstrate these states with fixture data.

## Reminders when getting in

In the phone app open **חשבון → התראות → תזכורת בטלפון בכניסה לרכב** and allow Android notifications. With trip measurement armed, Android Auto connection checks the selected vehicle. Opening the projected app also checks, independently of GPS recording. The first applicable reminder gets a phone notification, at most once per vehicle per local day. The phone can cache the next seven calendar days while open. Snoozes, dismissals, reminder preferences and muted Android channels are respected at the last sync. The notification opens the matching vehicle and reminder. A mileage reminder that crosses a threshold using recorded GPS since the latest unambiguous odometer explicitly labels the estimated distance. The odometer ledger stays based on driver readings.

Device check: enable the setting, close the phone UI, connect twice, switch vehicles, snooze a reminder, deny notifications and test the next day with the phone UI asleep. Once the seven-day snapshot expires, reopen the phone app to refresh it.

## Recording a stop

When the Android Auto host reports that the car is parked, the driver can mark a fill-up, expense or fault. This saves a timestamped draft for the active account and vehicle. When the projected home screen is open, a clear, recent position near one station also brings up a one-tap fill-up row with its name. It never records a purchase on proximity alone. Ambiguous or old fixes leave the station free to select. A marked expense or fault away from a known station can retain a single recent point on the device. The author can explicitly attach it to the editable note before saving. The host owns the parked gate, including on a phone projecting to a LEHX. A zero GPS speed does not unlock it.

Open **חשבון → רישום בעצירה** in the phone app to complete a marked stop. A standalone installation on the LEHX can also open the entry forms, but each installation keeps its own pending drafts. For a fill-up, type the full odometer or enter three digits and confirm the complete reading, including any thousand-kilometre rollover. A saved full-to-full segment shows the measured consumption and a personal average when one is available. The monthly tyre-pressure shortcut creates a recurring maintenance plan through the existing reminder editor.

## Device verification

1. Build the QA Android variant with the normal QA Firebase configuration. Native changes require a binary.
2. Use the Android Auto Desktop Head Unit to check POI discovery, host template limits, navigation, no-location fallback, disconnects, day rollover and sign-out. Exercise missing anchors, a partial tank and multiple vehicles. On a physical receiver install through Play Internal App Sharing **or** an internal test track.
3. Open the phone app once with the intended vehicle. Allow precise location when using the station finder, or explicitly enable trip measurement in Account to test range updates. Confirm the car still lists historical stations when current location is unavailable.
4. Compare the car's range with the phone's estimate and the odometer diary. Check the next confirmed full fill in the comparison on the phone. Keep the feature in trial until road measurements and the relevant host/review checks are available.

[POI app guide](https://developer.android.com/training/cars/apps/poi) · [Testing real vehicles](https://developer.android.com/training/cars/testing) · [Car app quality](https://developer.android.com/docs/quality-guidelines/car-app-quality)

Parked flow: try tapping an action in driving mode and while parked, then mark a stop, disconnect Android Auto, reopen the phone offline, complete the draft and reconnect. Confirm one record after a retry and check that a second account or vehicle cannot see the draft.
