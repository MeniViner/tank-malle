import { expect, it } from 'vitest';
import { odometerSuffix, stopId, stopLocationNote, type ParkedStop } from './parkedStops';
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

it('shares a one-off stop point in the editable note only by explicit choice', () => {
  const stop: ParkedStop = { id: 'local', kind: 'issue', at: 1, point: { lat: 31.66666, lng: 34.56666 } };
  expect(stopLocationNote(stop)).toBe('');
  expect(stopLocationNote({ ...stop, includePoint: true })).toContain('31.6667, 34.5667');
  expect(stopLocationNote({ ...stop, includePoint: true, point: { lat: NaN, lng: 190 } })).toBe('');
  expect(stopLocationNote({ ...stop, station: {name: 'תחנה'} })).toBe('תחנה');
});
