import { describe, expect, it } from 'vitest';
import { accountTotals, type AccountExport } from './accountExport';
import { EMPTY_CARE } from './maintenance/model';
import type { Vehicle } from './types';

const car = (id:string, archived=false):Vehicle => ({id,archived,make:'Test',model:'Car',fuelType:'95',priceAdjustment:0});
const row = (vehicle:Vehicle, id:string, day:string, odometer:number) => ({vehicle,fillup:{
  id,date:Date.parse(`${day}T12:00:00Z`),odometer,liters:10,pricePerLiter:7,totalCost:70,isFullTank:true,
}});
const base = (vehicles:Vehicle[]):AccountExport => ({vehicles,vehicleCare:Object.fromEntries(vehicles.map(v=>[v.id,EMPTY_CARE])),rows:[],observations:[],plans:[]});

describe('account mileage coverage',()=>{
  const a=car('a'), b=car('b'), archived=car('c',true), today='2026-12-19';
  it('keeps a measured subtotal when active and archived vehicles lack evidence',()=>{
    const data=base([a,b,archived]);
    data.rows=[row(a,'start','2026-12-01',100_000),row(a,'end','2026-12-12',105_555)];
    expect(accountTotals(data,today)).toMatchObject({distanceKnown:1,distanceUnknown:2,totalKm:5555,fillupCount:2,totalCost:140});
  });
  it('sums independent intervals without crossing vehicles, including a covered archive',()=>{
    const data=base([a,archived]);
    data.rows=[row(a,'a1','2026-12-01',100_000),row(a,'a2','2026-12-12',101_000),
      row(archived,'c1','2026-12-05',35_000),row(archived,'c2','2026-12-16',35_500)];
    expect(accountTotals(data,today)).toMatchObject({distanceKnown:2,distanceUnknown:0,totalKm:1500});
  });
  it('does not treat empty history, one reading, or a declining odometer as measured zero',()=>{
    const data=base([a,b,archived]);
    data.rows=[row(a,'a1','2026-12-01',100_000),row(b,'b1','2026-12-03',15000),row(b,'b2','2026-12-12',14000)];
    expect(accountTotals(data,today)).toMatchObject({distanceKnown:0,distanceUnknown:3,totalKm:0});
    expect(accountTotals(base([]),today)).toMatchObject({distanceKnown:0,distanceUnknown:0,totalKm:0});
  });
});
