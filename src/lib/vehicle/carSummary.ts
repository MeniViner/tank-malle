import { localDay, validDay, type CareData } from '../maintenance/model';
import type { useTripSnapshot } from '../native/trips';
import { buildSegments, filterSegmentsByRange, type Fillup } from '../stats';
import { TANK_SCHEMA_VERSION } from '../tank/config';
import { acceptedTripDistances } from '../tank/tripEvidence';
import type { TankObservation } from '../tank/types';
import { calculateTco } from '../tco';
import { buildLedger, mileageEvidence, periodSummary, reminderRows, type LedgerRow } from './derived';
import { EMPTY_EXTRA } from './model';
import { countsTowardOwnership } from './ownership';

type Period = 'last30' | 'month' | 'year';
export interface CarSummaryInput {
  now: number;
  fillups: Fillup[];
  observations: TankObservation[];
  care: CareData;
  tripSnapshot: Pick<ReturnType<typeof useTripSnapshot>, 'trips'|'capturedAt'>;
  gpsConsent: boolean;
  docs: unknown;
  kmPerDay: number | null;
  incomplete: boolean;
  ev: boolean;
}

const JOURNAL_LIMIT = 12;
function periodStart(today: Date, period: Period) {
  const day = new Date(today);
  // Calendar days, including today, even across a daylight-saving transition.
  day.setHours(0, 0, 0, 0);
  if (period === 'last30') day.setDate(day.getDate() - 29);
  else if (period === 'month') day.setDate(1);
  else day.setMonth(0, 1);
  return day;
}

function measuredTrips({ gpsConsent, tripSnapshot, now }: CarSummaryInput, start: number) {
  const { capturedAt, trips } = tripSnapshot;
  const buckets = gpsConsent && capturedAt > 0 && capturedAt <= now
    ? acceptedTripDistances(trips, capturedAt).filter(row => row.start >= start) : [];
  // TripStore emits short distance buckets. Join only exactly contiguous evidence.
  const records: { day:string; km:number }[] = [];
  let previousEnd: number | null = null;
  for (const bucket of buckets) {
    if (previousEnd === bucket.start) records[records.length - 1].km += bucket.km;
    else records.push({ day: localDay(new Date(bucket.start)), km: bucket.km });
    previousEnd = bucket.end;
  }
  return {
    gpsKm: records.length ? records.reduce((sum, row) => sum + row.km, 0) : null,
    gpsPartial: true,
    trips: records.slice(-JOURNAL_LIMIT).reverse(),
  };
}

function logType(row: LedgerRow, ev: boolean) {
  if (row.kind === 'fuel') return ev || ('energyUnit' in row.record && row.record.energyUnit === 'kWh') ? 'charge' : 'fuel';
  if (row.kind === 'service' || row.kind === 'expense' || row.kind === 'odometer') return row.kind;
  return null;
}

function estimatedCosts(input: CarSummaryInput, ledger: LedgerRow[], today: string) {
  // calculateTco amortises documents and excludes matching invoice categories.
  // A generic journal payment cannot be split between insurance policies.
  const { docs, kmPerDay, incomplete, ev } = input;
  const tco = calculateTco({ ledger, docs, today, kmPerDay, incomplete, ev });
  const mandatory = tco.parts.find(p => p.id === 'mandatory')?.value ?? null;
  const additional = tco.parts.find(p => p.id === 'coverage')?.value ?? null;
  const insurance = mandatory !== null && additional !== null ? 'complete'
    : mandatory !== null || additional !== null || ledger.some(row => row.day >= tco.windowStart
      && countsTowardOwnership(row) && 'category' in row.record && row.record.category === 'insurance')
      ? 'partial' : 'missing';
  const monthlyKm = tco.monthlyDistanceEstimate ?? null;
  const rate = (amount: number | null) => insurance === 'complete' && monthlyKm && amount !== null
    ? amount / monthlyKm : null;
  return {
    perKm: tco.complete ? tco.perKm : null, monthlyKm, insurance,
    mandatoryPerKm: rate(mandatory), additionalPerKm: rate(additional),
  };
}

/** Pure projection of one vehicle. Only a synthetic caller is wired into the parked build.
 * Do not spread source rows into the result. No free text, keys, exact times or location. */
export function carPeriod(input: CarSummaryInput, period: Period = 'last30') {
  const { now, care, ev, incomplete } = input;
  const today = new Date(now);
  const start = periodStart(today, period);
  const from = localDay(start), to = localDay(today);
  const fills = input.fillups.filter(row => row.date <= now);
  const observations = input.observations.filter(row => row.observedAt <= now);
  const ledger = buildLedger(fills, observations, care, EMPTY_EXTRA).filter(row => validDay(row.day) && row.day <= to);
  const evidence = mileageEvidence(fills, observations, care);
  const summary = periodSummary(ledger, evidence, from, to, incomplete);
  const km = incomplete || summary.continuityMissing ? null : summary.distance;
  const log = ledger.filter(row => row.day >= from && countsTowardOwnership(row)).flatMap(row => {
    const type = logType(row, ev);
    return type ? [{ day: row.day, type, odometer: row.odometer, agorot: row.amountAgorot }] : [];
  }).slice(0, JOURNAL_LIMIT);

  // Require explicit full-tank provenance, and never treat kWh as litres.
  const confirmed = fills.every(row => row.energyUnit !== 'kWh' && row.liters > 0
    && row.tankSchemaVersion === TANK_SCHEMA_VERSION && row.fillEndStateSource === 'user-confirmed');
  const segments = ev || !confirmed || incomplete || summary.mileageInconsistent || summary.ambiguous
    ? [] : filterSegmentsByRange(buildSegments(fills), +start, now);
  const litres = segments.reduce((sum, row) => sum + row.liters, 0);
  const kmPerL = litres > 0 ? segments.reduce((sum, row) => sum + row.km, 0) / litres : null;
  const serviceDay = incomplete ? null : reminderRows(care, evidence, to)
    .filter(row => row.plan.active && (row.status === 'soon' || row.status === 'later'))
    .map(row => row.due.day).filter(day => validDay(day) && day > to).sort()[0] ?? null;
  return {
    period, from, to, coverage: { from: summary.fromDay, to: summary.toDay, km },
    ...measuredTrips(input, +start), log, kmPerL, serviceDay,
    cost: summary.coveredCosts ?? {
      netAgorot: null, perKm: null, fuelPerKm: null, insurancePerKm: null,
      servicePerKm: null, refundPerKm: null, parkingPerKm: null, otherPerKm: null,
    },
    estimate: estimatedCosts(input, ledger, to),
  };
}
