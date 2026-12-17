import { describe, expect, it } from 'vitest';
import { parkingPlaces, parkingSummary, parseParkingReceipt, possibleParkingDuplicates } from './parking';
import { validCareRecord, type VehicleExpense } from './model';
import { careReplacementPatch } from './persistence';
import { carePayload } from './model';
const row = (id:string, patch:Partial<VehicleExpense> = {}): VehicleExpense => ({
  id,schemaVersion:1,version:1,day:'2026-12-05',title:'חניה',category:'parking',notes:'',costAgorot:2450,
  parkingCity:'אשקלון',parkingPlace:'חניון מרכזי',...patch,
});
describe('parking in the existing expense ledger',()=>{
  it('keeps optional metadata strict and keeps old parking records valid',()=>{
    expect(validCareRecord('vehicleExpenses',row('a'))).toBe(true);
    expect(validCareRecord('vehicleExpenses',row('b',{parkingCity:undefined,parkingPlace:undefined}))).toBe(false);
    const {parkingCity:_city,parkingPlace:_place,...legacy}=row('c');
    expect(validCareRecord('vehicleExpenses',legacy)).toBe(true);
    expect(validCareRecord('vehicleExpenses',row('d',{category:'other'}))).toBe(false);
    expect(validCareRecord('vehicleExpenses',row('e',{parkingPlace:'x'.repeat(121)}))).toBe(false);
    expect(careReplacementPatch(carePayload('vehicleExpenses',legacy),carePayload('vehicleExpenses',row('c')))).toHaveProperty('parkingCity');
  });
  it('groups by confirmed city, place and month without double counting or losing unknown costs',()=>{
    const result=parkingSummary([row('a'),row('b',{day:'2026-11-01',costAgorot:0}),row('c',{costAgorot:null,parkingCity:'ירושלים'}),
      row('d',{excluded:true}),row('e',{day:'2026-10-15'}),row('f',{parkingPlace:undefined,parkingCity:undefined,costAgorot:100})],'2026-11-01','2026-12-16');
    expect(result).toMatchObject({count:4,amount:2550,unknown:1});
    expect(result.cities).toEqual(expect.arrayContaining([expect.objectContaining({label:'אשקלון',amount:2450,count:2,unknown:0}),expect.objectContaining({label:'ירושלים',unknown:1,knownCount:0}),expect.objectContaining({label:'עיר לא צוינה',amount:100})]));
    expect(result.months.map(r=>r.key)).toEqual(['2026-12','2026-11']);
  });
  it('suggests frequently used places, distinguishes similarly named lots in different cities and never copies cost',()=>{
    expect(parkingPlaces([row('a'),row('b'),row('c',{parkingCity:'ירושלים'}),row('d',{parkingPlace:'אחר'})],'אשקלון','מרכז')).toEqual([
      {city:'אשקלון',place:'חניון מרכזי',count:2,lastDay:'2026-12-05'},
    ]);
  });
  it('warns about equivalent dates and amounts while permitting distinct confirmed places',()=>{
    expect(possibleParkingDuplicates([row('a'),row('b',{parkingPlace:'אחר'}),row('c',{costAgorot:50})],row('d')).map(r=>r.id)).toEqual(['a']);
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
