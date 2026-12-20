import { describe, expect, it } from 'vitest';
import { parkingPlaces, parkingSummary, parseParkingReceipt, possibleParkingDuplicates, parkingMetaOf, parkingNotesBody, composeParkingNotes, parkingTimeOf } from './parking';
import { validCareRecord, type VehicleExpense } from './model';
const row = (id:string, patch:Partial<VehicleExpense> & {city?:string;place?:string} = {}): VehicleExpense => {
  const {city = 'אשקלון', place = 'חניון מרכזי', ...rest} = patch;
  return { id,schemaVersion:1,version:1,day:'2026-12-05',title:'חניה',category:'parking',costAgorot:2450,
    notes: composeParkingNotes('', city, place), ...rest };
};
describe('parking in the existing expense ledger',()=>{
  it('stores metadata inside notes so every released build and the deployed rules accept the record',()=>{
    expect(validCareRecord('vehicleExpenses',row('a'))).toBe(true);
    expect(row('a').notes.split('\n').slice(1,3)).toEqual(['🅿 חניון: חניון מרכזי', '🅿 עיר: אשקלון']);
    expect(validCareRecord('vehicleExpenses',{...row('a'),parkingCity:'x'})).toBe(false);
    const legacy: VehicleExpense = {id:'c',schemaVersion:1,version:1,day:'2026-12-05',title:'חניה',category:'parking',notes:'',costAgorot:2450};
    expect(validCareRecord('vehicleExpenses',legacy)).toBe(true);
    expect(parkingMetaOf(legacy)).toEqual({city:'',place:''});
    expect(parkingMetaOf(row('a'))).toEqual({city:'אשקלון',place:'חניון מרכזי'});
    expect(parkingMetaOf({notes: composeParkingNotes('', '', 'מרכזי').trim()})).toEqual({city:'',place:'מרכזי'});
  });
  it('round-trips city, place and user notes without leaking marker lines',()=>{
    const notes = '🅿 עיר: שורה שנכתבה ביד\nהערה אישית';
    const composed = composeParkingNotes(notes, 'אשקלון', 'מרכזי');
    expect(parkingNotesBody(composed)).toBe(notes);
    const withTime=composeParkingNotes(notes,'אשקלון','מרכזי','15:45');
    expect(parkingTimeOf({notes:withTime})).toBe('15:45');
    expect(parkingMetaOf({notes:withTime})).toEqual({city:'אשקלון',place:'מרכזי'});
    expect(parkingNotesBody(withTime)).toBe(notes);
    expect(parkingTimeOf({notes:composed})).toBe('');
    expect(parkingNotesBody(notes)).toBe(notes);
    expect(parkingMetaOf({notes:composed})).toEqual({city:'אשקלון',place:'מרכזי'});
    expect(composeParkingNotes(notes, '', '')).toBe(notes);
    expect(parkingNotesBody(composeParkingNotes(composed, '', ''))).toBe(composed);
    expect(validCareRecord('vehicleExpenses', row('long', {notes: composeParkingNotes('x'.repeat(2000), 'אשקלון', '')}))).toBe(false);
  });
  it('groups by confirmed city, place and month without double counting or losing unknown costs',()=>{
    const result=parkingSummary([row('a'),row('b',{day:'2026-11-01',costAgorot:0}),row('c',{costAgorot:null,city:'ירושלים'}),
      row('d',{excluded:true}),row('e',{day:'2026-10-15'}),row('f',{place:'',city:'',costAgorot:100})],'2026-11-01','2026-12-16');
    expect(result).toMatchObject({count:4,amount:2550,unknown:1});
    expect(result.cities).toEqual(expect.arrayContaining([expect.objectContaining({label:'אשקלון',amount:2450,count:2,unknown:0}),expect.objectContaining({label:'ירושלים',unknown:1,knownCount:0}),expect.objectContaining({label:'עיר לא צוינה',amount:100})]));
    expect(result.months.map(r=>r.key)).toEqual(['2026-12','2026-11']);
  });
  it('suggests frequently used places, distinguishes similarly named lots in different cities and never copies cost',()=>{
    expect(parkingPlaces([row('a'),row('b'),row('c',{city:'ירושלים'}),row('d',{place:'אחר'})],'אשקלון','מרכז')).toEqual([
      {city:'אשקלון',place:'חניון מרכזי',count:2,lastDay:'2026-12-05'},
    ]);
  });
  it('warns about equivalent dates and amounts while permitting distinct confirmed places',()=>{
    expect(possibleParkingDuplicates([row('a'),row('b',{place:'אחר'}),row('c',{costAgorot:50})],row('d')).map(r=>r.id)).toEqual(['a']);
  });
});
describe('parking receipt fields',()=>{
  it('reads labelled Hebrew and English data without treating VAT or time as a total',()=>{
    expect(parseParkingReceipt('עיר: אשקלון\nחניון: מרכזי\nתאריך: 05/12/2026\nמע״מ: 3.4\nסה״כ לתשלום: 24.50 ₪')).toEqual({city:'אשקלון',place:'מרכזי',day:'2026-12-05',total:'24.5'});
    expect(parseParkingReceipt('Date: 2026-12-05\nTotal paid: 0.00\nParking lot: Central')).toMatchObject({total:'0',day:'2026-12-05',place:'Central'});
  });
  it('leaves ambiguous, negative, unlabeled and invalid fields blank and rejects credits',()=>{
    expect(parseParkingReceipt('Total paid: 12\nTotal paid: 32\nDate: 31/02/2026')).toMatchObject({total:'',day:''});
    expect(parseParkingReceipt('12.50\n52.50\nמע"מ: 5')).toMatchObject({total:''});
    expect(parseParkingReceipt('Total paid: -5')).toMatchObject({total:''});
    expect(()=>parseParkingReceipt('חשבונית זיכוי\nסכום ששולם: 12')).toThrow();
  });
});
