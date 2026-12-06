import { describe, expect, it } from 'vitest';
import { estimateTank } from './index';
import { prepareTripEvidence, distanceForDay, type TripDistance } from './tripEvidence';
import { compareTripForecasts } from './tripComparison';
import { startOfLocalDay } from './calendar';
import { DEFAULT_TANK_PREFERENCES } from './types';
import type { Fillup, Vehicle } from '../stats';
import type { ObservationEvent } from './observations';

const DAY = 86400000, MIN = 60000, zone = 'Asia/Jerusalem', t = Date.parse('2026-10-26T06:00:00Z');
const car: Vehicle = { id:'v', make:'Test', model:'Tank', fuelType:'95', archived:false, priceAdjustment:0,
  tankLiters:50, tankLitersSource:'user', declaredKmPerLiter:10, declaredSource:'user' };
const fill = (day:number, odo:number, liters:number):Fillup => ({id:String(day),date:t+day*DAY,odometer:odo,liters,
  pricePerLiter:7.5,totalCost:liters*7.5,isFullTank:true,fillEndState:'full',fillEndStateSource:'user-confirmed',tankSchemaVersion:2});
const fills = [-6,-4,-2,0].map((day,i)=>fill(day,1000+i*100,10));
function drive(start:number, km:number):TripDistance[] {
  return Array.from({length:Math.ceil(km/5)},(_,i)=>({start:start+i*5*MIN,end:start+(i+1)*5*MIN,km:Math.min(5,km-i*5)}));
}
const reading = (day:number,km:number):ObservationEvent => ({kind:'observation',id:String(day),at:t+day*DAY,odometer:km,level:null});
const project = (trips:TripDistance[]=[], now=t+6*60*MIN, history=fills) =>
  estimateTank({vehicle:car,fillups:history,observations:[],trips,preferences:DEFAULT_TANK_PREFERENCES,now,timeZone:zone});

describe('phone distance in a tank projection',()=>{
  it('retains the habits estimate byte-for-byte with no usable evidence',()=>{
    expect(project([{start:t-5*MIN,end:t+MIN,km:1},...drive(t+DAY,30)])).toEqual(project());
  });
  it('charges a long irregular drive once and leaves the real odometer alone',()=>{
    const base=project(), gps=project(drive(t+MIN,60));
    expect(gps.current.forecastKmSinceOdometer).toBeCloseTo(60);
    expect(gps.current.liters).toBeCloseTo(44);
    expect(gps.rangeToReserveKm).toBeCloseTo(315);
    expect(base.current.liters!).toBeGreaterThan(gps.current.liters!);
    expect(gps.lastOdometer).toEqual(base.lastOdometer);
    expect(gps.current.sd!).toBeGreaterThan(base.current.sd!);
  });
  it('keeps routine on a missing day and avoids subtracting the same commute twice',()=>{
    expect(distanceForDay(50,20,null)).toBe(50);
    expect(distanceForDay(50,0,1)).toBe(50);
    expect(distanceForDay(50,20,1)).toBe(35);
    expect(project(drive(t+MIN,5),t+DAY).current.liters).toEqual(project([],t+DAY).current.liters);
  });
  it('requires three independent consistent odometer intervals to trust lower daily GPS',()=>{
    const days=[-3,-2,-1,0], events=days.map((day,i)=>reading(day,i*100));
    const history=days.slice(0,-1).flatMap(d=>drive(t+d*DAY+MIN,95));
    expect(prepareTripEvidence(history,events,t,t+DAY,zone).coverage).toBeCloseTo(.95);
    expect(prepareTripEvidence(history.filter(r=>r.start<t-DAY),events,t,t+DAY,zone).coverage).toBeNull();
    expect(prepareTripEvidence(history,events.slice(0,3),t,t+DAY,zone).coverage).toBeNull();
  });
  it('restarts calibration after an odometer rollback',()=>{
    const days=[-3,-2,-1,0], events=days.map((day,i)=>reading(day,i*100));
    const history=days.slice(0,-1).flatMap(d=>drive(t+d*DAY+MIN,100));
    expect(prepareTripEvidence(history,[...events,reading(1,10)],t+DAY,t+2*DAY,zone).coverage).toBeNull();
  });
  it('never counts duplicated, conflicting, invalid, future or anchor-straddling buckets twice',()=>{
    const [good,overlap,good2]=drive(t,15);
    const bad={start:overlap.start+1,end:overlap.end,km:3};
    const rows=[good2,overlap,good,good,bad,{...good,km:NaN},{...good,km:500},...drive(t+2*DAY,20)];
    expect(prepareTripEvidence(rows,[],t,t+DAY,zone).observedKm).toBe(10);
    expect(prepareTripEvidence(rows,[],t+1,t+DAY,zone).observedKm).toBe(5);
  });
  it('allocates a short bucket across Jerusalem midnight over the DST weekend',()=>{
    const midnight=startOfLocalDay(Date.parse('2026-10-25T12:00:00Z'),zone);
    const result=prepareTripEvidence([{start:midnight-MIN,end:midnight+MIN,km:2}],[],midnight-DAY,midnight+DAY,zone);
    expect([...result.byDay.values()]).toEqual([1,1]);
  });
  it('resets at the next actual fill including a partial one and cannot invent a fuel anchor',()=>{
    const rows=drive(t+MIN,60);
    const partial={...fill(1,1360,4),isFullTank:false,fillEndState:'partial' as const};
    expect(project(rows,t+DAY+MIN,[...fills,partial])).toEqual(project([],t+DAY+MIN,[...fills,partial]));
    expect(project(rows,t+DAY,[]).current.liters).toBeNull();
  });
  it('keeps the uncertainty of a missed trip on a short day after consistently good capture',()=>{
    const closed=fills.slice(0,-1).flatMap(f=>drive(f.date+MIN,100));
    const short=project([...closed,...drive(t+MIN,5)],t+12*60*MIN);
    expect(short.current.tripCoverage).toBe(1);
    expect(short.current.forecastKmSinceOdometer).toBeCloseTo(15);
    expect(short.current.sd!).toBeGreaterThanOrEqual(2);
  });
  it('reports a sparse short-day replay even when GPS brings no improvement',()=>{
    const target=fill(1,1305,.5);
    const result=compareTripForecasts(car,[...fills,target],[],drive(t+MIN,5),t+2*DAY);
    expect(result.samples).toBe(1);
    expect(result.meanAbsoluteLiters!.baseline).toBeCloseTo(4.5);
    expect(result.meanAbsoluteLiters!.withGps).toBeCloseTo(4.5);
  });
  it('can report more optimistic fuel predictions when the phone misses part of a trip',()=>{
    const closed=fills.slice(0,-1).flatMap(f=>drive(f.date+MIN,100));
    const target=fill(1,1360,6);
    const result=compareTripForecasts(car,[...fills,target],[],[...closed,...drive(t+MIN,5)],t+2*DAY);
    // The three closed training intervals may also be scorable. Isolate the final prediction.
    const input={vehicle:car,fillups:fills,observations:[],now:target.date-1,preferences:DEFAULT_TANK_PREFERENCES};
    const a=estimateTank(input), b=estimateTank({...input,trips:[...closed,...drive(t+MIN,5)]});
    expect(Math.abs(b.current.liters!-44)).toBeGreaterThan(Math.abs(a.current.liters!-44));
    expect(result.optimistic.withGps).toBeGreaterThan(0);
  });
  it('scores both algorithms on the same held-out full fill and ignores future distance',()=>{
    const target=fill(1,1420,12), trips=drive(t+MIN,120);
    const run=(rows:TripDistance[], events=fills.concat(target))=>compareTripForecasts(car,events,[],rows,t+2*DAY);
    const score=run(trips);
    expect(score.samples).toBe(1);
    expect(score.meanAbsoluteLiters!.withGps).toBeCloseTo(5/3); // Next morning has no capture: retain its routine.
    expect(score.meanAbsoluteLiters!.baseline).toBeCloseTo(7);
    expect(score.meanAbsoluteKm!.withGps).toBeCloseTo(50/3);
    expect(run([...trips,...drive(t+DAY+MIN,70)])).toEqual(score);
    expect(run(trips,[...fills,{...target,continuityBreakBefore:true}]).samples).toBe(0);
  });
  it('retains the routine when GPS was lost and the remaining distance looks like a short day', () => {
    const closed = fills.slice(0,-1).flatMap(f => drive(f.date+MIN,100));
    const gap = {start:t+30*MIN, end:t+55*MIN, km:0, gap:true};
    const now = t+12*60*MIN;
    const habit = project([],now).current.forecastKmSinceOdometer!;
    const undetected = project([...closed,...drive(t+MIN,5)],now).current.forecastKmSinceOdometer!;
    expect(undetected).toBeCloseTo((habit+5)/2);
    expect(project([...closed,...drive(t+MIN,5),gap],now).current.forecastKmSinceOdometer).toBeCloseTo(habit);
  });
  it('compares missed post-enrolment intervals in the same denominator', () => {
    const targets = [fill(1,1360,6), fill(2,1420,6)];
    const result = compareTripForecasts(car,[...fills,...targets],[],drive(t+MIN,60),t+3*DAY);
    expect(result.samples).toBe(2);
    expect(result.withCapture).toBe(1);
    expect(result.distanceSamples).toBe(2);
  });
  it('does not start a comparison period from a malformed, future or unfinished bucket', () => {
    const target = fill(1,1360,6);
    for (const bad of [{start:1,end:2,km:900},{start:t,end:t+3*DAY,km:5},{start:t+DAY,end:t,km:5}]) {
      const report = compareTripForecasts(car,[...fills,target],[],[bad],t+2*DAY);
      expect(report.eligible).toBe(0);
    }
  });
});
