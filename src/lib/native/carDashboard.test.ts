import { expect, it } from 'vitest';
import { carRange, carReceipts, carStations } from './carDashboard';
import { estimateTank } from '../tank';
import { DEFAULT_TANK_PREFERENCES } from '../tank/types';
import type { Fillup } from '../stats';
const visit = (id:string,date:number,pricePerLiter:number,fuelType:Fillup['fuelType']='95'):Fillup =>
  ({id,date,pricePerLiter,fuelType,station:{name:'מרכז',stationId:'17'},odometer:100,liters:4,totalCost:30,isFullTank:true});
it('uses the latest known personal price for the right fuel before publication',()=>{
  const rows=[visit('a',1,7.25),visit('b',2,0),visit('c',3,6.55,'diesel'),visit('d',100,9)];
  expect(carStations(rows,'95',new Map(),5)[0].paid).toContain('7.25');
  expect(carStations(rows,'95',new Map([['b',true]]),5)[0].paid).toContain('0.00');
});
it('does not use a legacy name as a guessed location',()=>{
  const fill=visit('a',2,7);
  expect(carStations([{...fill,station:{name:'מרכז'}}],'95',new Map(),5)).toEqual([]);
});

import cases from '../../../android/app/src/test/resources/car-range-cases.csv?raw';
import { distanceForDay } from '../tank/tripEvidence';
it('matches the distance cases used by the Java car display', () => {
  for (const line of cases.trim().split('\n').slice(1)) {
    const [routine,gps,coverage,gap,expected] = line.split(',');
    expect(distanceForDay(+routine,+gps,+coverage || null,gap === 'true')).toBeCloseTo(+expected,8);
  }
});

it('publishes only GPS evidence after the real odometer and before the snapshot', () => {
  const anchor = Date.parse('2026-10-26T06:00:00Z');
  const day = 86_400_000, minute = 60_000, now = anchor + day + 6 * minute;
  const fillups = [-6,-4,-2,0].map((offset,index) => ({
    ...visit(String(index),anchor + offset * day,7.25),
    odometer: 1000 + index * 100, liters: 10, totalCost: 72.5,
    fillEndState: 'full' as const, fillEndStateSource: 'user-confirmed' as const, tankSchemaVersion: 2,
  }));
  const vehicle = {id:'car', make:'Test', model:'Tank', fuelType:'95' as const, archived:false,
    priceAdjustment:0, tankLiters:50, tankLitersSource:'user' as const, declaredKmPerLiter:10, declaredSource:'user' as const};
  const estimate = estimateTank({vehicle,fillups,observations:[],preferences:DEFAULT_TANK_PREFERENCES,now});
  const gap = (start:number) => ({start, end:start+minute, km:0, gap:true});
  const measured = {start:anchor+minute, end:anchor+3*minute, km:1.2};
  expect(carRange(estimate,[gap(anchor-2*minute),gap(now+minute),{...gap(now-minute),km:1}]))
    .toMatchObject({hasGps:false,partialGps:false,todayGps:0});
  expect(carRange(estimate,[measured])).toMatchObject({hasGps:true,partialGps:false,todayGps:0});
  expect(carRange(estimate,[measured,gap(anchor+4*minute)])).toMatchObject({hasGps:true,partialGps:true,todayGps:0});
  expect(carRange(estimate,[gap(now-minute)])).toMatchObject({hasGps:false,partialGps:true});
});

it('keeps the parked receipt list ordered, skips future entries and preserves unknown amounts', () => {
  const old = {...visit('old', 1, 7), totalCostUnknown: true};
  const free = {...visit('free', 3, 0), totalCost: 0};
  const rows = carReceipts([old, visit('future', 5, 7), free], 4);
  expect(rows).toHaveLength(2);
  expect(rows[0].body).toContain('0 ₪');
  expect(rows[1].body).not.toContain('₪');
});
