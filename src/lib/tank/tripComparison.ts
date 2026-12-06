import type { Fillup, Vehicle } from '../stats';
import { estimateTank } from './index';
import { TANK_SCHEMA_VERSION } from './config';
import type { TripDistance } from './tripEvidence';
import { DEFAULT_TANK_PREFERENCES, type TankObservation } from './types';

interface Pair { baseline: number; withGps: number }
export interface TripComparison {
  samples: number;
  eligible: number;
  optimistic: Pair;
  meanAbsoluteLiters: Pair | null;
  meanAbsoluteKm: Pair | null;
}

/** Retrospective paired replay. Score against the NEXT confirmed full before fitting that fill. */
export function compareTripForecasts(vehicle: Vehicle, fillups: readonly Fillup[], observations: readonly TankObservation[],
  trips: readonly TripDistance[], asOf: number): TripComparison {
  const result: TripComparison = { samples: 0, eligible: 0, optimistic: { baseline: 0, withGps: 0 },
    meanAbsoluteLiters: null, meanAbsoluteKm: null };
  if (!trips.length) return result;
  const history = [...fillups].filter(f => f.date <= asOf).sort((a,b) => a.date - b.date);
  const totals = { baseline: 0, withGps: 0 }, kmTotals = { baseline: 0, withGps: 0 };
  let distancePairs = 0;
  const firstTrip = trips.reduce((start,t) => Math.min(start,t.start), Infinity);
  for (const target of history.filter(f => f.date > firstTrip).slice(-40)) {
    if (target.fillEndState !== 'full' || target.fillEndStateSource !== 'user-confirmed'
      || target.tankSchemaVersion !== TANK_SCHEMA_VERSION || target.continuityBreakBefore || !(target.liters > 0)) continue;
    const now = target.date - 1;
    const input = { vehicle, now, preferences: DEFAULT_TANK_PREFERENCES,
      fillups: history.filter(f => f.date <= now && (f.createdAt ?? f.date) <= now),
      observations: observations.filter(o => o.observedAt <= now && o.recordedAt <= now) };
    const baseline = estimateTank(input), withGps = estimateTank({ ...input, trips });
    const capacity = baseline.capacityLiters;
    if (!baseline.capacityTrusted || !capacity || target.liters > capacity ||
      (target.capacityLitersAtEntry != null && Math.abs(capacity - target.capacityLitersAtEntry) > 0.1)
      || baseline.current.stale || baseline.activeNotes.length || baseline.current.liters === null) continue;
    result.eligible++;
    if (!withGps.current.observedTripKm || withGps.current.liters === null) continue;
    const truth = capacity - target.liters;
    result.samples++;
    for (const [name, liters] of [['baseline', baseline.current.liters], ['withGps', withGps.current.liters]] as const) {
      totals[name] += Math.abs(liters - truth);
      if (liters > truth) result.optimistic[name]++;
    }
    const last = baseline.lastOdometer;
    if (last && target.odometer >= last.value && (!baseline.lastRefuel || last.at >= baseline.lastRefuel.at)) {
      const actualKm = target.odometer - last.value;
      kmTotals.baseline += Math.abs((baseline.current.forecastKmSinceOdometer ?? 0) - actualKm);
      kmTotals.withGps += Math.abs((withGps.current.forecastKmSinceOdometer ?? 0) - actualKm);
      distancePairs++;
    }
  }
  if (result.samples) result.meanAbsoluteLiters = { baseline: totals.baseline / result.samples, withGps: totals.withGps / result.samples };
  if (distancePairs) result.meanAbsoluteKm = { baseline: kmTotals.baseline / distancePairs, withGps: kmTotals.withGps / distancePairs };
  return result;
}
