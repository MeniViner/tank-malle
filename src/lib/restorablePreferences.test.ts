import { expect, it } from 'vitest';
import { restorablePreferences } from './restorablePreferences';

it('does not restore or grant optional financial-summary consent from any backup value', () => {
  for (const shareTcoBenchmarks of [true, false, 'true', 1, null]) {
    expect(restorablePreferences({ shareTcoBenchmarks, shareBenchmarks: false, theme: 'dark' }))
      .toEqual({ shareBenchmarks: false, theme: 'dark' });
  }
});
it('retains the established restorable preference validation', () => {
  expect(restorablePreferences({ quickEntry: true, reminderLeadDays: 7, reminderLeadKm: 1000, units: 'kmPerLiter', customAccent: '#aabbcc' }))
    .toEqual({ quickEntry: true, reminderLeadDays: 7, reminderLeadKm: 1000, units: 'kmPerLiter', customAccent: '#aabbcc' });
  expect(restorablePreferences({ quickEntry: 'true', reminderLeadDays: 9, reminderLeadKm: '1000', units: 'bad', customAccent: 'bad' })).toEqual({});
});

it('never re-enables either kind of sharing from an old backup', () => {
  expect(restorablePreferences({shareBenchmarks:true,shareTcoBenchmarks:true,theme:'dark'})).toEqual({theme:'dark'});
  expect(restorablePreferences({shareBenchmarks:false,shareTcoBenchmarks:false,theme:'light'})).toEqual({shareBenchmarks:false,theme:'light'});
});

it('restores a positive selection and an explicit unselection as separate reminder preferences', () => {
  expect(restorablePreferences({reminderAt7Days:false,reminderAt14Days:true,reminderAt1000Km:'false'}))
    .toEqual({reminderAt7Days:false,reminderAt14Days:true});
});
