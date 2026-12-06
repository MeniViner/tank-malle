# Checking a phone-based fuel estimate

The current estimator learns litres/km from fill-ups, including partial fills inside closed segments. It projects distance after the last known odometer using personal travel history. An absolute level still needs a tank anchor. GPS supplies distance only. Time connected, speed zero and engine idle do not measure fuel.

## Taking a measurement

- Pair one phone with one selected vehicle for each recording. Record normal trips, an unusually long drive, a short day and an interval with a missed connection. At each end record the cluster odometer while parked. Use a passenger or the Desktop Head Unit for interaction testing.
- At a confirmed full fill, keep pump litres and the cluster odometer. Predictions must be made before incorporating that fill. A partial fill adds its volume and can advance the odometer, but cannot itself supply a full-tank comparison. Record missing fills and breaks.
- Compare the historical and GPS-assisted estimates on the **same** eligible refuels. Record mean absolute error in litres, distance error in km, the count of overoptimistic predictions and the number of eligible but unscored fills. Review poor cases individually. A single simulated drive is not field accuracy.
- Check tunnels, stationary drift, GNSS loss, projection disconnect/reconnect, a phone in another vehicle, permission revocation and a trip straddling a manual reading. Distinguish distance missing because Android could not record from distance actually driven.
- Coverage is provisional. The first three sufficiently long, consistent odometer intervals (at least 30 km each, capture ratio 85–108%, spread at most 12 percentage points) allow a short recorded day to influence the expected daily distance. Until then, GPS acts as a daily lower bound. A day with no fixes always retains the historical forecast. No reliable idle consumption is available.
- A synthetic 120 km drive followed by an unobserved morning (10 km/L fixture) yields a 7.00 L absolute error for habits alone and 1.67 L for the combined estimate. The remaining error illustrates the missed-coverage tradeoff. Run `npx vitest run src/lib/tank/tripEvidence.test.ts` to reproduce it. Results from this fixture do not validate any individual vehicle.

Two further held-out scenarios are in the same suite. With only 5 km driven on a sparse short day, both methods miss by 4.50 L. After three complete intervals, missing most of a new trip can make the GPS-assisted estimate more optimistic than habits alone. The fuel uncertainty includes the gap to the routine-distance alternative. The field comparison also counts fully missed intervals after the first accepted capture, and shows how many intervals actually have distance.

Field acceptance should use held-out data from the intended phone, car and receiver before turning on a new default. Current projected-car APIs report connection and optional OEM telemetry separately. [CarConnection](https://developer.android.com/reference/androidx/car/app/connection/CarConnection) · [Car Hardware APIs](https://developer.android.com/training/cars/apps/library/car-hardware-api)


## Validation before road testing

The Android recorder can report a known location outage as a time span with zero recorded distance. A day touched by an outage keeps the routine as a floor. A calibrated short day without a known outage is still ambiguous: the central estimate is halfway between the captured-distance estimate and the routine. This midpoint minimises the maximum error relative to these two alternatives, without claiming that either is the true distance. A long measured drive keeps its distance.

Run `npx vitest run src/lib/tank/tripScenarios.test.ts` to replay 1,440 combinations of day length (including both Jerusalem clock transitions), calibration, trip timing, coverage, outage evidence, daily distance and actual fuel economy. The comparable 15-case cells after calibration are:

| Distance captured | Routine MAE (L) | Previous GPS MAE (L) | Revised GPS MAE (L) |
| --- | ---: | ---: | ---: |
| 100% | 3.53 | 0.79 | 1.32 |
| 75% | 3.53 | 1.58 | 1.83 |
| 25% | 3.53 | 4.43 | 3.42 |
| 0% | 3.53 | 3.53 | 3.53 |

The tradeoff is explicit: lower error after a silent loss of most of the drive, higher error on genuinely short, fully recorded days. These are simulations with known truth. Use separate, held-out full fills on the driver's vehicle to decide which method fits that vehicle.
