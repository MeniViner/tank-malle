# Android Auto station companion

The projected entry point is a point-of-interest Car App Library service. The phone publishes a snapshot for its signed-in active vehicle. The car displays nearby stations and navigation, that vehicle's last paid price, and the existing oil/maintenance, inspection and insurance reminder digest. It checks notification preferences, dates, snoozes and dismissals through the same code as the phone. Phone push and local scheduled reminders remain available from Account.

An optional fuel estimate shows litres and distance **to the configured reserve**. While today's snapshot is recent, the car can apply new measured distance from the native recorder without reopening the phone. Older snapshots are labelled or suppressed. This is a consumption model, not an ECU reading. There is no station-specific “fuel quality” score: the route, traffic and fill endpoints confound it.

## Device verification

1. Build the QA Android variant with the normal QA Firebase configuration. Native changes require a binary.
2. Use the Android Auto Desktop Head Unit to check POI discovery, host template limits, navigation, no-location fallback, disconnects, day rollover and sign-out. Exercise missing anchors, a partial tank and multiple vehicles. On a physical receiver install through Play Internal App Sharing **or** an internal test track.
3. Open the phone app once with the intended vehicle. Allow precise location when using the station finder, or explicitly enable trip measurement in Account to test range updates. Confirm the car still lists historical stations when current location is unavailable.
4. Compare the car's range with the phone's estimate and the odometer diary. Check the next confirmed full fill in the comparison on the phone. Keep the feature in trial until road measurements and the relevant host/review checks are available.

[POI app guide](https://developer.android.com/training/cars/apps/poi) · [Testing real vehicles](https://developer.android.com/training/cars/testing) · [Car app quality](https://developer.android.com/docs/quality-guidelines/car-app-quality)
