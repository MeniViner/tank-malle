import { expect, it } from 'vitest';
import { odometerSuffix, stopId } from './parkedStops';
it('expands three digits with explicit thousand rollover',()=>{
  expect(odometerSuffix(146200,null,'257')).toBe(146257);
  expect(odometerSuffix(146998,null,'002')).toBe(147002);
  expect(odometerSuffix(146200,null,'200')).toBe(146200);
});
it('rejects unavailable, invalid or conflicting odometers',()=>{
  for (const text of ['1','2a4','1234','-01','']) expect(odometerSuffix(146200,null,text)).toBeNull();
  expect(odometerSuffix(146998,147000,'002')).toBeNull();
  expect(odometerSuffix(null,null,'002')).toBeNull();
  expect(odometerSuffix(9999999,null,'001')).toBeNull();
  expect(stopId('../foo')).toBe(false);
});
