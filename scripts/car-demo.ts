import { localDay, EMPTY_CARE } from '../src/lib/maintenance/model';
import { TANK_SCHEMA_VERSION } from '../src/lib/tank/config';
import type { Fillup } from '../src/lib/stats';
import { carPeriod, type CarSummaryInput } from '../src/lib/vehicle/carSummary';

// Only the QA asset generator and its tests may import these invented records.
export function demoRecords(today: Date): CarSummaryInput {
  const at = (days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, 12);
  const day = (days: number) => localDay(at(days));
  const fill = (days: number, odometer: number, liters: number): Fillup => ({
    id: 'fill' + days, date: +at(days), odometer, liters, pricePerLiter: 5.5, totalCost: liters * 5.5,
    isFullTank: true, tankSchemaVersion: TANK_SCHEMA_VERSION, fillEndState: 'full', fillEndStateSource: 'user-confirmed',
  });
  const trip = (days: number, km: number) => ({ start: +at(days), end: +at(days) + 5 * 60_000, km });
  const base = { schemaVersion: 1, version: 1, notes: '' } as const;
  return {
    now: +today, incomplete: false, ev: false,
    fillups: [fill(-28, 10000, 20), fill(-14, 10500, 40), fill(-1, 11000, 40)],
    observations: [],
    care: {
      serviceEvents: [{ ...base, id: 'service', title: 'Oil', jobs: ['oil'], garage: '', completedPlanIds: [],
        day: day(-2), odometer: 10960, costAgorot: 35000 }],
      vehicleExpenses: [
        { ...base, id: 'insurance', title: 'Policy', category: 'insurance', day: day(-19), costAgorot: 35000 },
        { ...base, id: 'refund', title: 'Refund', category: 'refund', day: day(-3), costAgorot: 5000 },
      ],
      odometerReadings: [{ ...base, id: 'reading', day: day(-10), odometer: 10640 }],
      maintenancePlans: [{ ...base, id: 'plan', title: 'Service', active: true, job: 'periodic',
        dueDay: day(20), dueOdometer: null, intervalKm: null, intervalMonths: null, basis: 'manual', source: 'owner' }],
    },
    gpsConsent: true, tripSnapshot: { capturedAt: +today, trips: [trip(-20, 8), trip(-6, 6.5), trip(-1, 4)] },
    kmPerDay: 40,
    docs: { mandatory: { cost: 1800 }, coverage: { type: 'comprehensive', cost: 2400 }, test: { cost: 1200 } },
  };
}

export function carDemo(today: Date) {
  const data = demoRecords(today);
  const missing = carPeriod({
    ...data, fillups: [], care: EMPTY_CARE, gpsConsent: false,
    tripSnapshot: { capturedAt: 0, trips: [] }, docs: {}, kmPerDay: null,
  });
  return {
    schemaVersion: 1, asOf: localDay(today), nickname: 'Sunny', nicknameHe: 'שמש',
    periods: [carPeriod(data), carPeriod(data, 'month'), carPeriod(data, 'year'), { ...missing, period: 'missing' }],
  };
}
