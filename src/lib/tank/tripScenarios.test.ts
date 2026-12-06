import { expect, it } from 'vitest';
import { estimateTank } from './index';
import { addLocalDays, startOfLocalDay } from './calendar';
import { DEFAULT_TANK_PREFERENCES } from './types';
import type { TripDistance } from './tripEvidence';
import type { Fillup, Vehicle } from '../stats';

const zone = 'Asia/Jerusalem', minute = 60_000;
const car: Vehicle = { id: 'fixture', make: 'Test', model: '50L', fuelType: '95', archived: false,
  priceAdjustment: 0, tankLiters: 50, tankLitersSource: 'user', declaredKmPerLiter: 10, declaredSource: 'user' };

function drive(start: number, km: number): TripDistance[] {
  return Array.from({length: Math.ceil(km / 5)}, (_, i) => ({
    start: start + i * 5 * minute, end: start + (i+1) * 5 * minute, km: Math.min(5, km-i*5),
  }));
}

it('compares 1,440 cases on normal, 23-hour and 25-hour days, with missed legs and reversed uploads', () => {
  let scored = 0;
  const standard = new Map<number, {baseline:number; gps:number; n:number}>();
  for (const date of ['2026-11-16', '2026-03-27', '2026-10-25']) {
    const start = startOfLocalDay(Date.parse(date + 'T12:00:00Z'),zone);
    const now = addLocalDays(start,1,zone)-1;
    const fillups: Fillup[] = [-6,-4,-2,0].map((offset,i) => ({
      id: String(i), date:addLocalDays(start,offset,zone), odometer:1000+i*100, liters:10, totalCost:70,
      pricePerLiter:7, isFullTank:true, fillEndState:'full', fillEndStateSource:'user-confirmed', tankSchemaVersion:2,
    }));
    const input = { vehicle:car, fillups, observations:[], now, timeZone:zone, preferences:DEFAULT_TANK_PREFERENCES };
    const baseline = estimateTank(input).current;
    const training = Array.from({length:6},(_,i) => drive(addLocalDays(start,i-6,zone)+60*minute,50)).flat();
    for (const calibrated of [false,true]) for (const split of [false,true]) for (const gap of [false,true]) {
      for (const fraction of [1,.75,.25,0]) for (const actualKm of [10,25,50,80,120]) {
        const captured = actualKm*fraction;
        const today = split ? [...drive(start+60*minute,captured/2), ...drive(start+12*60*minute,captured/2)]
          : drive(start+60*minute,captured);
        const trips = [...(calibrated ? training : []), ...today];
        if (today.length) trips.push(today[0]); // Retransmission.
        if (gap) trips.push({start:start+6*60*minute, end:start+7*60*minute, km:0, gap:true});
        const prediction = estimateTank({...input,trips:trips.reverse()}).current;
        expect(prediction.forecastKmSinceOdometer!).toBeGreaterThanOrEqual(captured-1e-7);
        if (gap || !fraction) expect(prediction.forecastKmSinceOdometer!).toBeGreaterThanOrEqual(baseline.forecastKmSinceOdometer!-1e-7);
        for (const trueEconomy of [8,10,12]) {
          const truth = 50 - actualKm/trueEconomy;
          expect(prediction.liters).toBeCloseTo(50 - prediction.forecastKmSinceOdometer!/10);
          if (date === '2026-11-16' && calibrated && !split && !gap) {
            const totals = standard.get(fraction) ?? {baseline:0,gps:0,n:0};
            totals.baseline += Math.abs(baseline.liters!-truth);
            totals.gps += Math.abs(prediction.liters!-truth);
            totals.n++;
            standard.set(fraction, totals);
          }
          scored++;
        }
      }
    }
  }
  expect(scored).toBe(1440);
  for (const [fraction, expected] of [[1,1.32],[.75,1.83],[.25,3.42],[0,3.53]]) {
    const total = standard.get(fraction)!;
    expect(total.baseline/total.n).toBeCloseTo(3.53,2);
    expect(total.gps/total.n).toBeCloseTo(expected,2);
  }
}, 30_000);
