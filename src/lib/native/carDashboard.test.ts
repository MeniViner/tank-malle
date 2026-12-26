import { expect, it } from 'vitest';
import { carFuelSummary, carRange, carReceipts, carStations } from './carDashboard';
import { estimateTank } from '../tank';
import { DEFAULT_TANK_PREFERENCES } from '../tank/types';
import type { Fillup } from '../stats';
const visit = (id:string,date:number,pricePerLiter:number,fuelType:Fillup['fuelType']='95'):Fillup =>
  ({id,date,pricePerLiter,fuelType,station:{name:'מרכז',stationId:'17'},odometer:100,liters:4,totalCost:30,isFullTank:true});
it('uses the latest known personal price for the right fuel before publication',()=>{
  const rows=[visit('a',1,7.25),visit('b',2,0),visit('c',3,6.55,'diesel'),visit('d',100,9)];
  expect(carStations(rows,'95',new Map(),5)[0].lastPricePerLiter).toBe(7.25);
  expect(carStations(rows,'95',new Map([['b',true]]),5)[0].lastPricePerLiter).toBe(0);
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

import { carBriefs } from './carBriefs';
import { calculateTco } from '../tco';

it('requires explicit fuel identity and sends only public keys and dated evidence', () => {
  const old = {...visit('old', 1, 7.52), fuelType: null, notes: 'private'};
  expect(carStations([old], '95', new Map(), 2)[0]).toEqual({id:'17'});
  expect(carStations([visit('missing', 1, 0)], '95', new Map(), 2)[0].lastPricePerLiter).toBeUndefined();
  expect(JSON.stringify(carReceipts([old], 2))).not.toContain('private');
});

it('keeps future data, wrong fuel prices and unknown amounts out of the brief', () => {
  const today = '2026-12-09', now = Date.parse(today);
  const tco = calculateTco({today, ledger: [], docs: null, kmPerDay: null});
  const fills = [visit('a', now - 5, 7.35), visit('other', now, 9.95, '98'), visit('future', now + 1, 8.33)];
  const briefs = carBriefs(fills, new Map(), now, today, false, '95', tco);
  expect(briefs.prices.value).toBe('7.35 ₪ לליטר');
  expect(briefs.prices.rows).toHaveLength(1);
  expect(briefs.spend.value).not.toContain('₪');
  expect(briefs.consumption.value).not.toContain('NaN');
  const charge = {...fills[0], energyUnit: 'kWh' as const, totalCost: 0, liters: 9};
  expect(carBriefs([charge], new Map(), now, today, true, '95', tco).prices.value).toBe('0.00 ₪ לקוט״ש');
  expect(carBriefs([{...charge,totalCostUnknown:true}], new Map(), now, today, true, '95', tco).prices.value).not.toContain('₪');
});

import { projectedCostPerKm } from '../tco';
it('preserves agorot for dashboard unit costs',()=>{
  for (const [n,text] of [[0.45,'0.45'],[0.77,'0.77'],[0.89,'0.89'],[1,'1.00']] as const)
    expect(projectedCostPerKm(n)).toBe(text+'\u202f₪ לק״מ');
  expect(projectedCostPerKm(null)).toBeNull();
});
it('publishes structured price and date including a confirmed free fill',()=>{
  const rows=carStations([visit('b',2,0)],'95',new Map([['b',true]]),5);
  expect(rows[0]).toMatchObject({lastPricePerLiter:0,lastPriceDate:expect.any(String)});
  expect(carStations([visit('b',2,0)],'95',new Map(),5)[0].lastPricePerLiter).toBeUndefined();
});

it('projects only bounded, past fuel data, not EV receipts or private notes',()=>{
  const first={...visit('a',1,7.35),odometer:100};
  const last={...visit('b',2,7.52),odometer:500,liters:40,notes:'secret'};
  const data=carFuelSummary([first,last,{...visit('future',5,8),odometer:600},
    {...visit('ev',3,1), energyUnit:'kWh'}],4,new Map());
  expect(data.history).toHaveLength(2);
  expect(data.history[0].paid).toBe('7.52 ₪ לליטר');
  expect(data.consumption).toBe('10.0 ק״מ לליטר');
  expect(JSON.stringify(data)).not.toContain('secret');
});

it('bounds station evidence, excludes coordinates, ignores bad timestamps and retains year',()=>{
  const now = Date.parse('2026-12-26T12:00:00Z');
  const fill = visit('ok',now,7.50);
  const input = {...fill,station:{name:'secret',stationId:'19',lat:32,lng:34}};
  expect(carStations([input,visit('bad',NaN,7)],'95',new Map(),now))
    .toEqual([{id:'19',lastPricePerLiter:7.5,lastPriceDate:'2026-12-26'}]);
  const many = Array.from({length:150},(_,i)=>({...fill,station:{name:'private',stationId:String(i)}}));
  expect(carStations(many,'95',new Map(),now)).toHaveLength(100);
});
