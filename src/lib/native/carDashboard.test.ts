import { expect, it } from 'vitest';
import { carStations } from './carDashboard';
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
