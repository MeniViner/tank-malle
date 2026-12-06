import { expect, it } from 'vitest';
import { decodeParkedStop, odometerSuffix, stopId, stopLocationNote, type ParkedStop } from './parkedStops';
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

it('keeps usable drafts in a malformed queue and never restores note-sharing consent', () => {
  const id='70dadbe1-70f9-4123-9381-2948cc27a190';
  const base={id,at:100,kind:'issue',point:{lat:31,lng:35},includePoint:true};
  for (const row of [null, [], false, {id}, {...base,at:101}, {...base,id:'invalid'}, {...base,kind:'bad'}])
    expect(decodeParkedStop(row,100)).toBeUndefined();
  const stop=decodeParkedStop({...base,station:{name:{invalid:true}}},100);
  expect(stop).toEqual({id,at:100,kind:'issue',point:{lat:31,lng:35}});
  expect(stopLocationNote(stop)).toBe('');
  expect(decodeParkedStop({...base,kind:'fillup'},100)?.point).toBeUndefined();
  expect(decodeParkedStop({...base,station:{name:' תחנה ',stationId:{},lat:400,lng:30}},100)?.station).toEqual({name:'תחנה'});
});
