import { describe, expect, it } from 'vitest';
import { carDemo, demoRecords } from './car-demo';
import { carPeriod } from '../src/lib/vehicle/carSummary';
import { buildLedger, mileageEvidence, periodSummary } from '../src/lib/vehicle/derived';
import { EMPTY_EXTRA } from '../src/lib/vehicle/model';
import { EMPTY_CARE } from '../src/lib/maintenance/model';

const now = new Date(2026, 11, 26, 14);
describe('parked QA asset', () => {
  it('uses civil dates, actual odometer coverage, closed segments and the next active reminder', () => {
    const { periods: [last, month, year, missing] } = carDemo(now);
    expect(last).toMatchObject({
      period: 'last30', from: '2026-11-27', to: '2026-12-26',
      coverage: { from: '2026-11-28', to: '2026-12-25', km: 1000 },
      gpsKm: 18.5, gpsPartial: true, kmPerL: 12.5, serviceDay: '2027-01-15',
    });
    expect(month.from).toBe('2026-12-01');
    expect(month.coverage.km).toBe(500);
    expect(month.cost.netAgorot).toBe(74000);
    expect(year.from).toBe('2026-01-01');
    expect(missing).toMatchObject({ period: 'missing', coverage: { km: null }, log: [], trips: [],
      gpsKm: null, kmPerL: null, serviceDay: null, cost: { perKm: null }, estimate: { insurance: 'missing' } });
    const january = carDemo(new Date(2027, 0, 1, 0, 1)).periods;
    expect(january[0].from).toBe('2026-12-03');
    expect(january[1].coverage.km).toBeNull();
    expect(january[2].trips).toEqual([]);
  });
  it('projects bounded newest-first typed journal rows with no source text, IDs or coordinates', () => {
    const data = demoRecords(now);
    const privateText = 'NEVER_RELAY';
    data.fillups[2].station = { stationId: privateText, name: privateText, lat: 30, lng: 35 };
    data.care.serviceEvents[0].notes = privateText;
    data.care.serviceEvents[0].garage = privateText;
    data.docs = { mandatory: { insurer: privateText } };
    const output = carPeriod(data);
    expect(output.trips.map(row => row.km)).toEqual([4, 6.5, 8]);
    expect(output.log.map(row => row.type).slice(0, 2)).toEqual(['fuel', 'service']);
    expect(Object.keys(output.log[0]).sort()).toEqual(['agorot', 'day', 'odometer', 'type']);
    expect(JSON.stringify(output)).not.toMatch(/NEVER_RELAY|stationId|lat"|lng"|garage|notes|address|owner|plate|vehicleId/);
    data.care.vehicleExpenses = Array.from({ length: 20 }, (_, i) =>
      ({ ...data.care.vehicleExpenses[0], id: 'expense' + i }));
    data.tripSnapshot.trips = Array.from({ length: 15 }, (_, i) => {
      const start = +new Date(2026, 11, i + 1, 12);
      return { start, end: start + 300000, km: 5 };
    });
    const capped = carPeriod(data);
    expect(capped.log).toHaveLength(12);
    expect(capped.trips).toHaveLength(12);
    expect(capped.gpsKm).toBe(75);
  });
  it('never substitutes GPS for odometer, or infers GPS consent from cached trips', () => {
    const data = demoRecords(now);
    expect(carPeriod({ ...data, gpsConsent: false })).toMatchObject({
      gpsKm: null, trips: [], coverage: { km: 1000 }, cost: { perKm: 1.2 },
    });
    expect(carPeriod({ ...data, fillups: [], care: EMPTY_CARE })).toMatchObject({
      gpsKm: 18.5, coverage: { km: null }, cost: { perKm: null },
    });
    const [bucket, second] = data.tripSnapshot.trips;
    data.tripSnapshot.trips = [bucket, bucket, second, { ...second, km: 3 }, { ...bucket, gap: true },
      { ...bucket, start: bucket.end, end: bucket.end + 300000, km: 3 },
      { start: +now, end: +now + 300000, km: 1 }];
    expect(carPeriod(data)).toMatchObject({ gpsKm: 11, trips: [{ km: 11 }] });
  });
  it('uses an active reminder instead of claiming combustion efficiency for EV or unknown evidence', () => {
    const data = demoRecords(now);
    const ev = carPeriod({ ...data, ev: true });
    expect(ev.kmPerL).toBeNull();
    expect(ev.log[0].type).toBe('charge');
    expect(ev.serviceDay).toBe('2027-01-15');
    data.care.maintenancePlans[0].active = false;
    data.fillups[1].fillEndStateSource = null;
    expect(carPeriod(data)).toMatchObject({ kmPerL: null, serviceDay: null });
  });
});

describe('one documented ownership interval and a separate monthly estimate', () => {
  it('matches phone units, signed refunds, no depreciation and no policy double counting', () => {
    const data = demoRecords(now);
    const { cost, estimate, from, to } = carPeriod(data);
    const phone = periodSummary(buildLedger(data.fillups, [], data.care, EMPTY_EXTRA),
      mileageEvidence(data.fillups, [], data.care), from, to);
    expect(cost).toEqual({ netAgorot: 120000, perKm: 1.2, fuelPerKm: .55, insurancePerKm: .35,
      servicePerKm: .35, refundPerKm: -.05, parkingPerKm: null, otherPerKm: null });
    expect(phone.costPerKm).toBe(cost.perKm);
    expect(phone.fuelPerKm).toBe(cost.fuelPerKm);
    expect(estimate.monthlyKm).toBe(1216);
    expect(estimate.perKm).toBeCloseTo(((550 + 350 - 50) / 2 + (1800 + 2400 + 1200) / 12) / 1216);
    expect(estimate.mandatoryPerKm).toBeCloseTo(150 / 1216);
    expect(estimate.additionalPerKm).toBeCloseTo(200 / 1216);
    expect(carPeriod({ ...data, kmPerDay: null }).estimate.perKm).toBeNull();
  });
  it('sums actual parking/tolls in agorot, excludes off-interval and non-ownership rows', () => {
    const data = demoRecords(now);
    const expense = data.care.vehicleExpenses[0];
    data.care.vehicleExpenses.push(
      { ...expense, id: 'parking', category: 'parking', costAgorot: 511 },
      { ...expense, id: 'toll', category: 'toll', costAgorot: 9 },
      { ...expense, id: 'other', category: 'other', costAgorot: 37 },
      { ...expense, id: 'older', day: '2026-11-27', costAgorot: 12345 },
      { ...expense, id: 'excluded', costAgorot: null, excluded: true });
    const { cost } = carPeriod(data);
    expect(cost.netAgorot).toBe(120557);
    expect(cost.perKm).toBeCloseTo(1.20557, 8);
    expect(cost.insurancePerKm).toBe(.35);
    expect(cost.parkingPerKm).toBeCloseTo(.0052, 8);
    expect(cost.otherPerKm).toBeCloseTo(.00037, 8);
  });
  it('does not split unattributed partial policy evidence or present an incomplete estimated rate', () => {
    const data = demoRecords(now);
    data.docs = { mandatory: { cost: 1800 }, test: { cost: 1200 } };
    expect(carPeriod(data).estimate).toMatchObject({ perKm: null, insurance: 'partial',
      mandatoryPerKm: null, additionalPerKm: null });
    data.docs = {};
    expect(carPeriod(data).estimate.insurance).toBe('partial');
    data.care.vehicleExpenses.shift();
    expect(carPeriod(data).estimate.insurance).toBe('missing');
    expect(carPeriod(data).cost.insurancePerKm).toBeNull();
  });
  it('rejects resets, gaps, uncertain boundaries, unknown costs and incomplete data', () => {
    const data = demoRecords(now);
    expect(carPeriod({ ...data, incomplete: true }).cost.perKm).toBeNull();
    data.fillups[1].odometer = 9000;
    expect(carPeriod(data).coverage.km).toBeNull();
    expect(carPeriod(data).cost.perKm).toBeNull();
    data.fillups[1].odometer = 10500;
    data.fillups[1].continuityBreakBefore = true;
    expect(carPeriod(data).cost.perKm).toBeNull();
    data.fillups[1].continuityBreakBefore = false;
    data.fillups[1].totalCostUnknown = true;
    expect(carPeriod(data).cost.perKm).toBeNull();
    data.fillups[1].totalCostUnknown = false;
    data.care.vehicleExpenses[0].day = '2026-12-25';
    expect(carPeriod(data).cost.perKm).toBeNull();
    data.care.vehicleExpenses[0].day = '2026-12-10';
    data.fillups.push({ ...data.fillups[2], id: 'conflict', odometer: 11001 });
    expect(carPeriod(data).cost.perKm).toBeNull();
  });
  it('accepts a service payment recorded on the very row documenting a day-only boundary', () => {
    const data = demoRecords(now);
    data.fillups = [];
    data.care.vehicleExpenses = [];
    const snapshot = carPeriod(data);
    expect(snapshot.coverage.km).toBe(320);
    expect(snapshot.cost.netAgorot).toBe(35000);
    expect(snapshot.cost.perKm).toBe(350 / 320);
  });
  it('distinguishes documented distance without any costs from a recorded free entry', () => {
    const data = demoRecords(now);
    data.fillups = [];
    const reading = data.care.odometerReadings[0];
    const expense = data.care.vehicleExpenses[0];
    data.care = { ...EMPTY_CARE, odometerReadings: [reading,
      { ...reading, id: 'end', day: '2026-12-25', odometer: 11000 }] };
    expect(carPeriod(data)).toMatchObject({ coverage: { km: 360 }, cost: { netAgorot: null, perKm: null } });
    data.care.vehicleExpenses = [{ ...expense, costAgorot: 0, day: '2026-12-22' }];
    expect(carPeriod(data).cost).toMatchObject({ perKm: 0, fuelPerKm: null, insurancePerKm: 0 });
    data.care.vehicleExpenses[0].day = reading.day;
    expect(carPeriod(data).cost.perKm).toBeNull();
  });
});
