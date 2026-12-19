import { describe, expect, it } from 'vitest';
import type { OutboxOperation } from './outbox';
import { isPreferenceEdit, preferenceBaseMatches, preferenceEdit, preferenceEditMatches, preferenceEntries, preferenceRecoveryGroups } from './settingsPatch';
import { DEFAULT_SETTINGS, type UserSettings } from './types';

function edit(revision:number, patch:Partial<UserSettings>, base=DEFAULT_SETTINGS): OutboxOperation {
  const [entry] = preferenceEntries(base,patch);
  if (!entry) throw new Error('fixture must have a preference');
  return {opId:`op${revision}`,uid:'owner',vehicleId:null,kind:'settings.update',opType:'update',path:'users/owner',docId:'owner',docKey:'users/owner',payload:entry.payload,beforeImage:entry.beforeImage,revision,version:revision,status:'pending',error:null,attempts:1,createdAt:1,updatedAt:1,clientVersion:'test'};
}

describe('settings outbox patch scope',()=>{
  it('journals the authored leaves independently and drops undefined values',()=>{
    expect(preferenceEntries({...DEFAULT_SETTINGS,reminderLeadKm:1000},{theme:'dark',reminderLeadKm:500,units:undefined})).toEqual([
      {key:'theme',value:'dark',payload:{settingsPatchV1:true,settings:{theme:'dark'}},beforeImage:{settings:{theme:'system'}}},
      {key:'reminderLeadKm',value:500,payload:{settingsPatchV1:true,settings:{reminderLeadKm:500}},beforeImage:{settings:{reminderLeadKm:1000}}},
    ]);
  });
  it('acknowledges only the authored leaf and keeps other server values out of conflict detection',()=>{
    const op=edit(1,{theme:'dark'});
    expect(preferenceEditMatches(op,{settings:{theme:'dark',units:'litersPer100',syncNotifications:false}})).toBe(true);
    expect(preferenceEditMatches(op,{settings:{theme:'light',units:'litersPer100'}})).toBe(false);
    expect(preferenceBaseMatches(op,{settings:{units:'litersPer100'}})).toBe(true);
    expect(preferenceBaseMatches(op,{settings:{theme:'light',units:'litersPer100'}})).toBe(false);
    expect(preferenceBaseMatches(op,{settings:{theme:'system'},deletionPending:true})).toBe(false);
    expect(preferenceBaseMatches(op,null)).toBe(false);
  });
  it('keeps the most recent operation per leaf and never groups legacy, other-account, or existing conflicts with it',()=>{
    const theme=edit(1,{theme:'dark'}), units=edit(2,{units:'litersPer100'}), newer=edit(3,{theme:'light'});
    const legacy={...edit(4,{theme:'dark'}),payload:{settings:{...DEFAULT_SETTINGS,theme:'dark'}}};
    const conflicted={...edit(5,{theme:'dark'}),status:'conflict' as const};
    const other={...edit(6,{theme:'dark'}),uid:'other',path:'users/other'};
    const groups=preferenceRecoveryGroups([theme,units,newer,legacy,conflicted,other]);
    expect(groups.map(g=>[g.newest.opId,...g.superseded.map(o=>o.opId)])).toEqual([['op3','op1'],['op2'],['op6']]);
    expect(isPreferenceEdit(legacy)).toBe(false);
  });
  it('does not parse injected or malformed leaf values, owner paths, or unrelated write kinds',()=>{
    const op=edit(1,{theme:'dark'});
    for(const bad of [
      {...op,uid:'other'}, {...op,vehicleId:'v1'}, {...op,kind:'fillup.update' as const}, {...op,opType:'set' as const},
      {...op,payload:{settingsPatchV1:true,settings:{theme:'dark',units:'litersPer100'}}},
      {...op,payload:{settingsPatchV1:true,settings:{'theme.invalid':'dark'}}},
      {...op,payload:{settingsPatchV1:true,settings:{theme:{unexpected:'dark'}}}},
    ]) expect(preferenceEdit(bad)).toBeNull();
  });
});
